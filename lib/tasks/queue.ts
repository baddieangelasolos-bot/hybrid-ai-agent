import { TaskRecord, TaskQueueOptions, DEFAULT_QUEUE_OPTIONS, TaskStatus } from './types';
import { TaskStore, defaultTaskStore } from './store';

interface QueueStats {
  total: number;
  queued: number;
  running: number;
  waitingApproval: number;
  paused: number;
  retrying: number;
  completed: number;
  failed: number;
  cancelled: number;
}

export class TaskQueue {
  private store: TaskStore;
  private running = new Map<string, { owner: string; startTime: number }>();
  private options: TaskQueueOptions;

  constructor(store?: TaskStore, options?: Partial<TaskQueueOptions>) {
    this.store = store ?? defaultTaskStore;
    this.options = { ...DEFAULT_QUEUE_OPTIONS, ...options };
  }

  /** Enqueue a new task. Returns the task record. */
  enqueue(task: Parameters<TaskStore['create']>[0]): TaskRecord {
    const existing = task.idempotencyKey ? this.store.findByIdempotencyKey(task.idempotencyKey) : undefined;
    if (existing) return existing;
    return this.store.create(task);
  }

  /** Get queue statistics. */
  getStats(): QueueStats {
    const tasks = this.store.listAll();
    const stats: QueueStats = {
      total: tasks.length,
      queued: 0,
      running: 0,
      waitingApproval: 0,
      paused: 0,
      retrying: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const t of tasks) {
      switch (t.status) {
        case 'queued': stats.queued++; break;
        case 'running': stats.running++; break;
        case 'waiting_approval': stats.waitingApproval++; break;
        case 'paused': stats.paused++; break;
        case 'retrying': stats.retrying++; break;
        case 'completed': stats.completed++; break;
        case 'failed': stats.failed++; break;
        case 'cancelled': stats.cancelled++; break;
      }
    }
    return stats;
  }

  /** Get tasks for a user. */
  getUserTasks(userId: string): TaskRecord[] {
    return this.store.listByUser(userId);
  }

  /** Claim a task for execution (sets running status and lease). */
  claim(taskId: string, owner: string): TaskRecord | undefined {
    const task = this.store.get(taskId);
    if (!task || task.status !== 'queued') return undefined;
    const now = Date.now();
    const updated = this.store.update(taskId, {
      status: 'running',
      startedAt: now,
      lastHeartbeatAt: now,
      workerLeaseOwner: owner,
      workerLeaseExpiry: now + this.options.leaseDurationMs,
      updatedAt: now,
    });
    if (updated) {
      this.running.set(taskId, { owner, startTime: now });
      this.store.addEvent(taskId, 'status_change', 'Task claimed for execution', { owner });
    }
    return updated;
  }

  /** Release a claimed task (set back to queued). */
  release(taskId: string): TaskRecord | undefined {
    const task = this.store.get(taskId);
    if (!task) return undefined;
    this.running.delete(taskId);
    return this.store.update(taskId, {
      status: 'queued',
      workerLeaseOwner: undefined,
      workerLeaseExpiry: undefined,
      updatedAt: Date.now(),
    });
  }

  /** Heartbeat for a running task. */
  heartbeat(taskId: string, owner: string): TaskRecord | undefined {
    const task = this.store.get(taskId);
    if (!task || task.status !== 'running') return undefined;
    if (task.workerLeaseOwner !== owner) return undefined;
    return this.store.heartbeat(taskId, owner);
  }

  /** Complete a task. */
  complete(taskId: string, resultSummary?: string, artifactIds?: string[]): TaskRecord | undefined {
    this.running.delete(taskId);
    return this.store.complete(taskId, resultSummary, artifactIds);
  }

  /** Fail a task. */
  fail(taskId: string, errorCode: string, errorMessage: string): TaskRecord | undefined {
    this.running.delete(taskId);
    return this.store.fail(taskId, errorCode, errorMessage);
  }

  /** Cancel a task. */
  cancel(taskId: string): TaskRecord | undefined {
    this.running.delete(taskId);
    return this.store.cancel(taskId);
  }

  /** Pause a task. */
  pause(taskId: string): TaskRecord | undefined {
    this.running.delete(taskId);
    return this.store.pause(taskId);
  }

  /** Resume a paused task. */
  resume(taskId: string): TaskRecord | undefined {
    return this.store.resume(taskId);
  }

  /** Get tasks that need lease recovery (stale running tasks). */
  getStaleLeases(): TaskRecord[] {
    const stale = this.store.getStaleLeases();
    for (const t of stale) {
      this.running.delete(t.id);
    }
    return stale;
  }

  /** Recover a stale lease by resetting to queued. */
  recoverStaleLease(taskId: string): TaskRecord | undefined {
    const task = this.store.get(taskId);
    if (!task) return undefined;
    this.running.delete(taskId);
    return this.store.update(taskId, {
      status: 'queued',
      workerLeaseOwner: undefined,
      workerLeaseExpiry: undefined,
      updatedAt: Date.now(),
    });
  }

  /** Get tasks due for retry. */
  getDueRetries(): TaskRecord[] {
    return this.store.getDueRetries();
  }

  /** Retry a failed task (reset to queued with incremented retry count). */
  retry(taskId: string): TaskRecord | undefined {
    const task = this.store.get(taskId);
    if (!task) return undefined;
    if (task.status !== 'failed' && task.status !== 'retrying') return undefined;
    if (task.retryCount >= task.maxRetries) return undefined;
    return this.store.update(taskId, {
      status: 'queued',
      retryCount: task.retryCount + 1,
      updatedAt: Date.now(),
    });
  }

  /** Check if user has reached concurrency limit. */
  canUserStartMore(userId: string): boolean {
    const userRunning = [...this.running.entries()].filter(
      ([, info]) => true
    );
    // We don't track user in running map, check store instead
    const userTasks = this.store.listByUser(userId);
    const runningCount = userTasks.filter((t) => t.status === 'running').length;
    return runningCount < this.options.maxConcurrentPerUser;
  }

  /** Get the store instance. */
  getStore(): TaskStore {
    return this.store;
  }
}

export const defaultTaskQueue = new TaskQueue();
