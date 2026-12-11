import { TaskRecord, TaskStatus, TaskType, TaskQueueOptions, DEFAULT_QUEUE_OPTIONS } from './types';
import { TaskQueue } from './queue';
import { TaskStore } from './store/task-store';
import { defaultTaskStore } from './store/task-store';
import { defaultTaskQueue } from './queue';
import { 
  notifyTaskCompleted, 
  notifyTaskFailed, 
  notifyTaskNeedsApproval,
  notifyError,
  notifyApprovalGranted,
} from '@/lib/notifications';

export interface TaskExecutor {
  execute(task: TaskRecord): Promise<{ success: boolean; resultSummary?: string; artifactIds?: string[]; errorCode?: string; errorMessage?: string }>;
}

export interface WorkerOptions {
  workerId: string;
  pollIntervalMs: number;
  leaseDurationMs: number;
  heartbeatIntervalMs: number;
  maxConcurrentTasks: number;
  executors: Map<TaskType, TaskExecutor>;
  onTaskStart?: (task: TaskRecord) => void;
  onTaskComplete?: (task: TaskRecord, result: { success: boolean; resultSummary?: string }) => void;
  onTaskFail?: (task: TaskRecord, error: { errorCode: string; errorMessage: string }) => void;
}

export interface WorkerStats {
  workerId: string;
  isRunning: boolean;
  currentTasks: number;
  completedTasks: number;
  failedTasks: number;
  startedAt: number;
  lastPollAt: number;
}

const DEFAULT_WORKER_OPTIONS: Partial<WorkerOptions> = {
  pollIntervalMs: 5000,
  leaseDurationMs: DEFAULT_QUEUE_OPTIONS.leaseDurationMs,
  heartbeatIntervalMs: DEFAULT_QUEUE_OPTIONS.heartbeatIntervalMs,
  maxConcurrentTasks: 3,
};

export class TaskWorker {
  private workerId: string;
  private queue: TaskQueue;
  private store: TaskStore;
  private pollIntervalMs: number;
  private leaseDurationMs: number;
  private heartbeatIntervalMs: number;
  private maxConcurrentTasks: number;
  private executors: Map<TaskType, TaskExecutor>;
  private onTaskStart?: (task: TaskRecord) => void;
  private onTaskComplete?: (task: TaskRecord, result: { success: boolean; resultSummary?: string }) => void;
  private onTaskFail?: (task: TaskRecord, error: { errorCode: string; errorMessage: string }) => void;

  private running = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimers: Map<string, ReturnType<typeof setInterval>> = new Map();
  private activeTasks = new Set<string>();
  private stats: WorkerStats;

  constructor(options: WorkerOptions) {
    this.workerId = options.workerId;
    this.queue = defaultTaskQueue;
    this.store = defaultTaskStore;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_WORKER_OPTIONS.pollIntervalMs!;
    this.leaseDurationMs = options.leaseDurationMs ?? DEFAULT_WORKER_OPTIONS.leaseDurationMs!;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_WORKER_OPTIONS.heartbeatIntervalMs!;
    this.maxConcurrentTasks = options.maxConcurrentTasks ?? DEFAULT_WORKER_OPTIONS.maxConcurrentTasks!;
    this.executors = options.executors;
    this.onTaskStart = options.onTaskStart;
    this.onTaskComplete = options.onTaskComplete;
    this.onTaskFail = options.onTaskFail;

    this.stats = {
      workerId: this.workerId,
      isRunning: false,
      currentTasks: 0,
      completedTasks: 0,
      failedTasks: 0,
      startedAt: 0,
      lastPollAt: 0,
    };
  }

  getWorkerId(): string {
    return this.workerId;
  }

  getStats(): WorkerStats {
    return { ...this.stats, currentTasks: this.activeTasks.size };
  }

  isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.stats.isRunning = true;
    this.stats.startedAt = Date.now();

    await this.recoverStaleTasks();
    this.pollTimer = setInterval(() => this.poll(), this.pollIntervalMs);
    this.poll();
  }

  async stop(): Promise<void> {
    if (!this.running) return;
    this.running = false;
    this.stats.isRunning = false;

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    for (const [taskId, timer] of this.heartbeatTimers) {
      clearInterval(timer);
    }
    this.heartbeatTimers.clear();

    await this.releaseAllTasks();
  }

  private async recoverStaleTasks(): Promise<void> {
    const staleTasks = this.queue.getStaleLeases();
    for (const task of staleTasks) {
      const recovered = this.queue.recoverStaleLease(task.id);
      if (recovered) {
        this.store.addEvent(task.id, 'status_change', `Task recovered by worker ${this.workerId}`, {
          recoveredBy: this.workerId,
          previousStatus: task.status,
        });
      }
    }
  }

  private async poll(): Promise<void> {
    if (!this.running) return;
    this.stats.lastPollAt = Date.now();

    const availableSlots = this.maxConcurrentTasks - this.activeTasks.size;
    if (availableSlots <= 0) return;

    const dueRetries = this.queue.getDueRetries();
    for (const task of dueRetries) {
      if (availableSlots <= 0) break;
      const retried = this.queue.retry(task.id);
      if (retried) {
        this.store.addEvent(task.id, 'status_change', `Task retry triggered by worker ${this.workerId}`, {
          retryCount: retried.retryCount,
          workerId: this.workerId,
        });
      }
    }

    for (let i = 0; i < availableSlots; i++) {
      const task = this.queue.getNextRunnableTask();
      if (!task) break;

      if (!this.queue.canUserStartMore(task.userId)) continue;

      if (task.requiresApproval && !task.approved) {
        this.store.setStatus(task.id, 'waiting_approval', 'Task requires approval', { workerId: this.workerId });
        this.store.addEvent(task.id, 'approval', 'Task waiting for user approval', { workerId: this.workerId });
        
        await notifyTaskNeedsApproval(task.userId, task.id, task.title, task.approvalId ?? '', `/taskbar?task=${task.id}`);
        continue;
      }

      const claimed = this.queue.claim(task.id, this.workerId);
      if (claimed) {
        this.activeTasks.add(claimed.id);
        this.startTaskExecution(claimed);
      }
    }

    this.pollApprovedTasks(availableSlots);
  }

  private async pollApprovedTasks(availableSlots: number): Promise<void> {
    if (availableSlots <= 0) return;

    const allTasks = this.store.listAll();
    const approvedTasks = allTasks.filter(
      (t) => t.status === 'waiting_approval' && t.approved && t.requiresApproval
    );

    for (const task of approvedTasks) {
      if (availableSlots <= 0) break;

      if (!this.queue.canUserStartMore(task.userId)) continue;

      const claimed = this.queue.claim(task.id, this.workerId);
      if (claimed) {
        this.activeTasks.add(claimed.id);
        
        await notifyApprovalGranted(task.userId, task.id, task.title, task.approvalId ?? '', `/taskbar?task=${task.id}`);
        
        this.startTaskExecution(claimed);
        availableSlots--;
      }
    }
  }

  private async startTaskExecution(task: TaskRecord): Promise<void> {
    this.onTaskStart?.(task);

    const executor = this.executors.get(task.type);
    if (!executor) {
      await this.handleTaskError(task, 'NO_EXECUTOR', `No executor registered for task type: ${task.type}`);
      return;
    }

    const heartbeatTimer = setInterval(() => {
      this.queue.heartbeat(task.id, this.workerId);
    }, this.heartbeatIntervalMs);
    this.heartbeatTimers.set(task.id, heartbeatTimer);

    try {
      const result = await executor.execute(task);

      if (result.success) {
        await this.completeTask(task, result.resultSummary, result.artifactIds);
      } else {
        await this.handleTaskError(task, result.errorCode ?? 'EXECUTION_FAILED', result.errorMessage ?? 'Task execution failed');
      }
    } catch (error) {
      await this.handleTaskError(task, 'EXECUTION_ERROR', error instanceof Error ? error.message : String(error));
    } finally {
      this.activeTasks.delete(task.id);
      const timer = this.heartbeatTimers.get(task.id);
      if (timer) {
        clearInterval(timer);
        this.heartbeatTimers.delete(task.id);
      }
    }
  }

  private async completeTask(task: TaskRecord, resultSummary?: string, artifactIds?: string[]): Promise<void> {
    const completed = this.queue.complete(task.id, resultSummary, artifactIds);
    if (completed) {
      this.stats.completedTasks++;
      this.onTaskComplete?.(completed, { success: true, resultSummary });
      this.store.addEvent(task.id, 'status_change', 'Task completed successfully', {
        resultSummary,
        artifactIds,
        workerId: this.workerId,
      });

      await notifyTaskCompleted(task.userId, task.id, task.title, `/taskbar?task=${task.id}`);
    }
  }

  private async handleTaskError(task: TaskRecord, errorCode: string, errorMessage: string): Promise<void> {
    const failed = this.queue.fail(task.id, errorCode, errorMessage);
    if (failed) {
      this.stats.failedTasks++;
      this.onTaskFail?.(failed, { errorCode, errorMessage });
      this.store.addEvent(task.id, 'error', `Task failed: ${errorMessage}`, {
        errorCode,
        errorMessage,
        retryCount: failed.retryCount,
        maxRetries: failed.maxRetries,
        workerId: this.workerId,
      });

      if (failed.retryCount >= failed.maxRetries) {
        await notifyTaskFailed(task.userId, task.id, task.title, errorCode, errorMessage, `/taskbar?task=${task.id}`);
      } else {
        await notifyError(task.userId, errorCode, errorMessage, task.id, task.title, `/taskbar?task=${task.id}`);
      }

      if (failed.retryCount < failed.maxRetries) {
        this.store.addEvent(task.id, 'status_change', `Task will retry (${failed.retryCount}/${failed.maxRetries})`, {
          nextRetryAt: failed.nextRetryAt,
          workerId: this.workerId,
        });
      }
    }
  }

  private async releaseAllTasks(): Promise<void> {
    for (const taskId of this.activeTasks) {
      this.queue.release(taskId);
    }
    this.activeTasks.clear();
  }

  async executeTaskDirectly(task: TaskRecord): Promise<{ success: boolean; resultSummary?: string; artifactIds?: string[]; errorCode?: string; errorMessage?: string }> {
    if (task.requiresApproval && !task.approved) {
      this.store.setStatus(task.id, 'waiting_approval', 'Task requires approval', { workerId: this.workerId });
      return { success: false, errorCode: 'REQUIRES_APPROVAL', errorMessage: 'Task requires approval before execution' };
    }

    const executor = this.executors.get(task.type);
    if (!executor) {
      return { success: false, errorCode: 'NO_EXECUTOR', errorMessage: `No executor for task type: ${task.type}` };
    }

    const claimed = this.queue.claim(task.id, this.workerId);
    if (!claimed) {
      return { success: false, errorCode: 'CLAIM_FAILED', errorMessage: 'Could not claim task' };
    }

    this.activeTasks.add(task.id);
    const heartbeatTimer = setInterval(() => {
      this.queue.heartbeat(task.id, this.workerId);
    }, this.heartbeatIntervalMs);
    this.heartbeatTimers.set(task.id, heartbeatTimer);

    try {
      const result = await executor.execute(claimed);
      if (result.success) {
        await this.completeTask(claimed, result.resultSummary, result.artifactIds);
      } else {
        await this.handleTaskError(claimed, result.errorCode ?? 'EXECUTION_FAILED', result.errorMessage ?? 'Task execution failed');
      }
      return result;
    } catch (error) {
      const errorResult = { success: false, errorCode: 'EXECUTION_ERROR', errorMessage: error instanceof Error ? error.message : String(error) };
      await this.handleTaskError(claimed, errorResult.errorCode, errorResult.errorMessage);
      return errorResult;
    } finally {
      this.activeTasks.delete(task.id);
      const timer = this.heartbeatTimers.get(task.id);
      if (timer) {
        clearInterval(timer);
        this.heartbeatTimers.delete(task.id);
      }
    }
  }
}

export function createDefaultExecutors(): Map<TaskType, TaskExecutor> {
  const executors = new Map<TaskType, TaskExecutor>();

  executors.set('chat', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Chat task completed: ${task.title}`,
      };
    },
  });

  executors.set('coding', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Coding task completed: ${task.title}`,
      };
    },
  });

  executors.set('research', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Research task completed: ${task.title}`,
      };
    },
  });

  executors.set('browser', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Browser task completed: ${task.title}`,
      };
    },
  });

  executors.set('selfmod', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Self-modification task completed: ${task.title}`,
      };
    },
  });

  executors.set('vercel', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Vercel task completed: ${task.title}`,
      };
    },
  });

  executors.set('maintenance', {
    async execute(task: TaskRecord) {
      return {
        success: true,
        resultSummary: `Maintenance task completed: ${task.title}`,
      };
    },
  });

  return executors;
}

let defaultWorker: TaskWorker | null = null;

export function getDefaultWorker(): TaskWorker {
  if (!defaultWorker) {
    defaultWorker = new TaskWorker({
      workerId: `worker-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      pollIntervalMs: 5000,
      leaseDurationMs: DEFAULT_QUEUE_OPTIONS.leaseDurationMs,
      heartbeatIntervalMs: DEFAULT_QUEUE_OPTIONS.heartbeatIntervalMs,
      maxConcurrentTasks: 3,
      executors: createDefaultExecutors(),
    });
  }
  return defaultWorker;
}

export async function startDefaultWorker(): Promise<TaskWorker> {
  const worker = getDefaultWorker();
  await worker.start();
  return worker;
}

export async function stopDefaultWorker(): Promise<void> {
  if (defaultWorker) {
    await defaultWorker.stop();
    defaultWorker = null;
  }
}