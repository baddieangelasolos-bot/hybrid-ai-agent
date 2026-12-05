import { TaskRecord, TaskEvent, TaskQueueOptions, DEFAULT_QUEUE_OPTIONS, TaskStatus, TaskType, TaskArtifact } from './types';

const TASKS_PREFIX = 'tasks/';
const EVENTS_PREFIX = 'task-events/';

interface TaskStoreOptions {
  queueOptions?: Partial<TaskQueueOptions>;
}

export class TaskStore {
  private options: TaskQueueOptions;
  private tasks: Map<string, TaskRecord> = new Map();
  private events: Map<string, TaskEvent[]> = new Map();
  private dirty = false;

  constructor(opts: TaskStoreOptions = {}) {
    this.options = { ...DEFAULT_QUEUE_OPTIONS, ...opts.queueOptions };
  }

  /** Create a new task record. */
  create(task: {
    userId: string;
    title: string;
    type?: string;
    description?: string;
    idempotencyKey?: string;
    requiresApproval?: boolean;
    metadata?: Record<string, unknown>;
    maxRetries?: number;
    tags?: string[];
    conversationId?: string;
    originatingMessageId?: string;
    workspaceId?: string;
    branch?: string;
    approvalId?: string;
    planSummary?: string;
    originalRequest?: string;
    currentPhase?: string;
    currentStep?: string;
    progressPercent?: number;
    id?: string;
  }): TaskRecord {
    const now = Date.now();
    const record: TaskRecord = {
      id: task.id ?? crypto.randomUUID(),
      userId: task.userId,
      conversationId: task.conversationId,
      originatingMessageId: task.originatingMessageId,
      type: (task.type ?? 'chat') as TaskType,
      title: task.title,
      description: task.description,
      status: 'queued',
      progressPercent: task.progressPercent,
      currentPhase: task.currentPhase,
      currentStep: task.currentStep,
      planSummary: task.planSummary,
      originalRequest: task.originalRequest,
      workspaceId: task.workspaceId,
      branch: task.branch,
      approvalId: task.approvalId,
      requiresApproval: task.requiresApproval ?? false,
      approved: false,
      createdAt: now,
      updatedAt: now,
      retryCount: 0,
      maxRetries: task.maxRetries ?? this.options.maxRetries,
      idempotencyKey: task.idempotencyKey ?? crypto.randomUUID(),
      tags: task.tags ?? [],
      metadata: task.metadata ?? {},
    };
    this.tasks.set(record.id, record);
    this.dirty = true;
    this.addEvent(record.id, 'status_change', `Task created: ${record.title}`, { status: record.status });
    return record;
  }

  /** Get a task by ID. */
  get(taskId: string): TaskRecord | undefined {
    return this.tasks.get(taskId);
  }

  /** List all tasks for a user. */
  listByUser(userId: string): TaskRecord[] {
    return [...this.tasks.values()].filter((t) => t.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** List all tasks. */
  listAll(): TaskRecord[] {
    return [...this.tasks.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Update a task's fields. */
  update(taskId: string, patch: Partial<TaskRecord>): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated: TaskRecord = { ...existing, ...patch, updatedAt: Date.now() };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    return updated;
  }

  /** Update task status and add an event. */
  setStatus(taskId: string, status: TaskStatus, message?: string, data?: Record<string, unknown>): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const now = Date.now();
    const updated: TaskRecord = {
      ...existing,
      status,
      updatedAt: now,
      ...(status === 'running' && !existing.startedAt ? { startedAt: now } : {}),
      ...(status === 'completed' ? { completedAt: now } : {}),
      ...(status === 'failed' ? { completedAt: now } : {}),
    };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.addEvent(taskId, 'status_change', message ?? `Status changed to ${status}`, { status, previousStatus: existing.status, ...data });
    return updated;
  }

  /** Update task progress. */
  setProgress(taskId: string, progressPercent: number, currentPhase?: string, currentStep?: string): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated: TaskRecord = {
      ...existing,
      progressPercent,
      currentPhase: currentPhase ?? existing.currentPhase,
      currentStep: currentStep ?? existing.currentStep,
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.addEvent(taskId, 'progress', `Progress: ${progressPercent}%`, { progressPercent, currentPhase, currentStep });
    return updated;
  }

  /** Record a checkpoint. */
  setCheckpoint(taskId: string, data: Record<string, unknown>): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated: TaskRecord = {
      ...existing,
      checkpointData: { ...(existing.checkpointData ?? {}), ...data },
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.addEvent(taskId, 'checkpoint', 'Checkpoint saved', data);
    return updated;
  }

  /** Record a heartbeat for lease renewal. */
  heartbeat(taskId: string, owner: string, leaseDurationMs?: number): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const now = Date.now();
    const updated: TaskRecord = {
      ...existing,
      lastHeartbeatAt: now,
      workerLeaseOwner: owner,
      workerLeaseExpiry: now + (leaseDurationMs ?? this.options.leaseDurationMs),
      updatedAt: now,
    };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.addEvent(taskId, 'heartbeat', 'Heartbeat received', { owner, expiry: updated.workerLeaseExpiry });
    return updated;
  }

  /** Increment retry count and schedule next retry. */
  incrementRetry(taskId: string, errorCode?: string, errorMessage?: string): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const retryCount = existing.retryCount + 1;
    const nextRetryAt = Date.now() + this.calculateBackoff(retryCount);
    const updated: TaskRecord = {
      ...existing,
      retryCount,
      nextRetryAt,
      status: 'retrying',
      errorCode,
      errorMessage,
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.addEvent(taskId, 'error', `Retry ${retryCount}/${existing.maxRetries}: ${errorMessage ?? errorCode ?? 'unknown'}`, { retryCount, maxRetries: existing.maxRetries, nextRetryAt });
    return updated;
  }

  /** Mark task as completed. */
  complete(taskId: string, resultSummary?: string, artifactIds?: string[]): TaskRecord | undefined {
    return this.setStatus(taskId, 'completed', 'Task completed', { resultSummary, artifactIds });
  }

  /** Mark task as failed. */
  fail(taskId: string, errorCode: string, errorMessage: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'failed', `Task failed: ${errorMessage}`, { errorCode, errorMessage });
  }

  /** Cancel a task. */
  cancel(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'cancelled', 'Task cancelled');
  }

  /** Pause a task. */
  pause(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'paused', 'Task paused');
  }

  /** Resume a task. */
  resume(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'queued', 'Task resumed');
  }

  /** Add an event to a task's timeline. */
  addEvent(taskId: string, type: TaskEvent['type'], message: string, data?: Record<string, unknown>): TaskEvent {
    const event: TaskEvent = {
      id: crypto.randomUUID(),
      taskId,
      type,
      message,
      data,
      timestamp: Date.now(),
    };
    const existing = this.events.get(taskId) ?? [];
    existing.push(event);
    this.events.set(taskId, existing);
    this.dirty = true;
    return event;
  }

  /** Get events for a task. */
  getEvents(taskId: string): TaskEvent[] {
    return this.events.get(taskId) ?? [];
  }

  /** Get tasks that need lease recovery (stale leases). */
  getStaleLeases(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (task) =>
        (task.status === 'running' || task.status === 'retrying') &&
        task.workerLeaseExpiry &&
        task.workerLeaseExpiry < nowMs - this.options.staleLeaseAfterMs
    );
  }

  /** Get tasks that are due for retry. */
  getDueRetries(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (task) => task.status === 'retrying' && task.nextRetryAt && task.nextRetryAt <= nowMs
    );
  }

  /** Get all queued tasks ready to run. */
  getQueuedTasks(): TaskRecord[] {
    return [...this.tasks.values()].filter((t) => t.status === 'queued');
  }

  /** Check idempotency - return existing task if key matches. */
  findByIdempotencyKey(key: string): TaskRecord | undefined {
    return [...this.tasks.values()].find((t) => t.idempotencyKey === key);
  }

  /** Get all task IDs for a user. */
  getTaskIdsByUser(userId: string): string[] {
    return this.listByUser(userId).map((t) => t.id);
  }

  /** Mark dirty for persistence. */
  markDirty(): void {
    this.dirty = true;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  clearDirty(): void {
    this.dirty = false;
  }

  calculateBackoff(retryCount: number): number {
    const base = this.options.retryBaseDelayMs;
    const max = this.options.retryMaxDelayMs;
    const exponential = base * Math.pow(2, retryCount - 1);
    const jitter = Math.random() * base * 0.5;
    return Math.min(exponential + jitter, max);
  }

  /* ------------------------------- artifacts ------------------------------- */

  private artifacts: Map<string, TaskArtifact[]> = new Map();

  /** Add an artifact to a task. */
  addArtifact(taskId: string, artifact: Omit<TaskArtifact, 'id' | 'createdAt' | 'taskId'>): TaskArtifact {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found.`);

    const { taskId: _taskId, id: _id, ...rest } = artifact as TaskArtifact & { taskId?: string; id?: string };
    const newArtifact: TaskArtifact = {
      id: crypto.randomUUID(),
      taskId,
      ...rest,
      createdAt: Date.now(),
      metadata: rest.metadata ?? {},
    };

    const existing = this.artifacts.get(taskId) ?? [];
    existing.push(newArtifact);
    this.artifacts.set(taskId, existing);
    this.dirty = true;

    // Link artifact to task record
    const taskRecord = this.tasks.get(taskId);
    if (taskRecord) {
      taskRecord.resultArtifactIds = [...(taskRecord.resultArtifactIds ?? []), newArtifact.id];
      taskRecord.updatedAt = Date.now();
    }

    return newArtifact;
  }

  /** Get an artifact by ID. */
  getArtifact(artifactId: string): TaskArtifact | undefined {
    for (const artifacts of this.artifacts.values()) {
      const found = artifacts.find((a) => a.id === artifactId);
      if (found) return found;
    }
    return undefined;
  }

  /** Get all artifacts for a task. */
  getArtifactsByTask(taskId: string): TaskArtifact[] {
    return this.artifacts.get(taskId) ?? [];
  }

  /** Update an artifact's content or metadata. */
  updateArtifact(artifactId: string, patch: Partial<TaskArtifact>): TaskArtifact | undefined {
    for (const [taskId, artifacts] of this.artifacts.entries()) {
      const idx = artifacts.findIndex((a) => a.id === artifactId);
      if (idx >= 0) {
        const updated: TaskArtifact = { ...artifacts[idx], ...patch, metadata: { ...artifacts[idx].metadata, ...patch.metadata } };
        artifacts[idx] = updated;
        this.dirty = true;
        return updated;
      }
    }
    return undefined;
  }

  /** Delete an artifact from a task. */
  deleteArtifact(artifactId: string): boolean {
    for (const [taskId, artifacts] of this.artifacts.entries()) {
      const idx = artifacts.findIndex((a) => a.id === artifactId);
      if (idx >= 0) {
        artifacts.splice(idx, 1);
        this.dirty = true;

        // Unlink from task record
        const task = this.tasks.get(taskId);
        if (task) {
          task.resultArtifactIds = (task.resultArtifactIds ?? []).filter((id) => id !== artifactId);
          task.updatedAt = Date.now();
        }
        return true;
      }
    }
    return false;
  }
}

export const defaultTaskStore = new TaskStore();
