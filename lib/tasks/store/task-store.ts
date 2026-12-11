import {
  type TaskRecord,
  type TaskEvent,
  type TaskQueueOptions,
  type TaskStatus,
  type TaskType,
  type TaskArtifact,
  type DeadLetterEntry,
  DEFAULT_QUEUE_OPTIONS,
} from '../types';
import { mergeQueueOptions } from './queue-options';
import {
  createTaskRecord,
  updateTaskRecord,
  setTaskStatus,
  setTaskProgress,
  setTaskCheckpoint,
  setTaskHeartbeat,
  incrementTaskRetry,
  setTaskPriority,
} from './task-record';
import { EventStore } from './event-store';
import { DeadLetterQueue, createDeadLetterEntry } from './dead-letter';
import {
  type StoredTaskData,
  loadFromStorage,
  saveToStorage,
  serializeForStorage,
  deserializeFromStorage,
} from './persistence';

export interface TaskStoreOptions {
  queueOptions?: Partial<TaskQueueOptions>;
  persist?: boolean;
  storage?: Storage;
  autoSaveIntervalMs?: number;
}

export class TaskStore {
  private options: TaskQueueOptions;
  private tasks: Map<string, TaskRecord> = new Map();
  private eventStore: EventStore = new EventStore();
  private deadLetterQueue: DeadLetterQueue = new DeadLetterQueue();
  private dirty = false;
  private artifacts: Map<string, TaskArtifact[]> = new Map();
  private persistEnabled: boolean;
  private storage?: Storage;
  private autoSaveInterval?: ReturnType<typeof setInterval>;

  constructor(opts: TaskStoreOptions = {}) {
    this.options = mergeQueueOptions(opts.queueOptions);
    this.persistEnabled = opts.persist ?? false;
    this.storage = opts.storage;

    if (this.persistEnabled) {
      this.loadFromStorage();
      if (opts.autoSaveIntervalMs) {
        this.startAutoSave(opts.autoSaveIntervalMs);
      }
    }
  }

  private async loadFromStorage(): Promise<void> {
    const data = await loadFromStorage(this.storage);
    if (data) {
      this.tasks = data.tasks;
      this.eventStore.setEvents(data.events);
      this.deadLetterQueue.setInternalMap(data.deadLetterQueue);
      this.options = data.options;
    }
  }

  private async saveToStorage(): Promise<void> {
    const data: StoredTaskData = {
      version: 1,
      tasks: this.tasks,
      events: this.eventStore.getAllEvents(),
      deadLetterQueue: this.deadLetterQueue.getInternalMap(),
      options: this.options,
    };
    await saveToStorage(data, this.storage);
    this.dirty = false;
  }

  private startAutoSave(intervalMs: number): void {
    this.autoSaveInterval = setInterval(() => {
      if (this.dirty) {
        this.saveToStorage().catch(console.error);
      }
    }, intervalMs);
  }

  stopAutoSave(): void {
    if (this.autoSaveInterval) {
      clearInterval(this.autoSaveInterval);
      this.autoSaveInterval = undefined;
    }
  }

  async persist(): Promise<void> {
    if (this.persistEnabled && this.dirty) {
      await this.saveToStorage();
    }
  }

  getOptions(): TaskQueueOptions {
    return { ...this.options };
  }

  create(input: {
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
    priority?: number;
    scheduledAt?: number;
  }): TaskRecord {
    const record = createTaskRecord(input, { maxRetries: this.options.maxRetries });
    this.tasks.set(record.id, record);
    this.dirty = true;
    this.eventStore.addEvent(record.id, 'status_change', `Task created: ${record.title}`, { status: record.status });
    return record;
  }

  get(taskId: string): TaskRecord | undefined {
    return this.tasks.get(taskId);
  }

  listByUser(userId: string): TaskRecord[] {
    return [...this.tasks.values()]
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  listAll(): TaskRecord[] {
    return [...this.tasks.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  update(taskId: string, patch: Partial<TaskRecord>): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated = updateTaskRecord(existing, patch);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    return updated;
  }

  setStatus(
    taskId: string,
    status: TaskStatus,
    message?: string,
    data?: Record<string, unknown>
  ): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const now = Date.now();
    const updated = setTaskStatus(existing, status, now);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(
      taskId,
      'status_change',
      message ?? `Status changed to ${status}`,
      { status, previousStatus: existing.status, ...data }
    );
    return updated;
  }

  setProgress(
    taskId: string,
    progressPercent: number,
    currentPhase?: string,
    currentStep?: string
  ): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated = setTaskProgress(existing, progressPercent, currentPhase, currentStep);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(taskId, 'progress', `Progress: ${progressPercent}%`, {
      progressPercent,
      currentPhase,
      currentStep,
    });
    return updated;
  }

  setCheckpoint(taskId: string, data: Record<string, unknown>): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated = setTaskCheckpoint(existing, data);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(taskId, 'checkpoint', 'Checkpoint saved', data);
    return updated;
  }

  heartbeat(
    taskId: string,
    owner: string,
    leaseDurationMs?: number
  ): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const now = Date.now();
    const updated = setTaskHeartbeat(existing, owner, leaseDurationMs ?? this.options.leaseDurationMs, now);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(taskId, 'heartbeat', 'Heartbeat received', {
      owner,
      expiry: updated.workerLeaseExpiry,
    });
    return updated;
  }

  incrementRetry(
    taskId: string,
    errorCode?: string,
    errorMessage?: string
  ): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated = incrementTaskRetry(
      existing,
      errorCode,
      errorMessage,
      (retryCount) => this.calculateBackoff(retryCount)
    );
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(
      taskId,
      'error',
      `Retry ${updated.retryCount}/${existing.maxRetries}: ${errorMessage ?? errorCode ?? 'unknown'}`,
      { retryCount: updated.retryCount, maxRetries: existing.maxRetries, nextRetryAt: updated.nextRetryAt }
    );
    return updated;
  }

  complete(taskId: string, resultSummary?: string, artifactIds?: string[]): TaskRecord | undefined {
    return this.setStatus(taskId, 'completed', 'Task completed', { resultSummary, artifactIds });
  }

  fail(taskId: string, errorCode: string, errorMessage: string): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;

    if (existing.retryCount >= existing.maxRetries) {
      return this.moveToDeadLetter(taskId, errorCode, errorMessage, 'Max retries exceeded');
    }

    return this.setStatus(taskId, 'failed', `Task failed: ${errorMessage}`, { errorCode, errorMessage });
  }

  cancel(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'cancelled', 'Task cancelled');
  }

  pause(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'paused', 'Task paused');
  }

  resume(taskId: string): TaskRecord | undefined {
    return this.setStatus(taskId, 'queued', 'Task resumed');
  }

  addEvent(
    taskId: string,
    type: TaskEvent['type'],
    message: string,
    data?: Record<string, unknown>
  ): TaskEvent {
    return this.eventStore.addEvent(taskId, type, message, data);
  }

  getEvents(taskId: string): TaskEvent[] {
    return this.eventStore.getEvents(taskId);
  }

  getStaleLeases(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (task) =>
        (task.status === 'running' || task.status === 'retrying') &&
        task.workerLeaseExpiry &&
        task.workerLeaseExpiry < nowMs - this.options.staleLeaseAfterMs
    );
  }

  getDueRetries(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (task) => task.status === 'retrying' && task.nextRetryAt && task.nextRetryAt <= nowMs
    );
  }

  getQueuedTasks(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (t) => t.status === 'queued' && (!t.scheduledAt || t.scheduledAt <= nowMs)
    );
  }

  getDueScheduledTasks(now?: number): TaskRecord[] {
    const nowMs = now ?? Date.now();
    return [...this.tasks.values()].filter(
      (t) => t.status === 'queued' && t.scheduledAt && t.scheduledAt <= nowMs
    );
  }

  setTaskPriority(taskId: string, priority: number): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;
    const updated = setTaskPriority(existing, priority);
    this.tasks.set(taskId, updated);
    this.dirty = true;
    this.eventStore.addEvent(taskId, 'status_change', `Task priority changed to ${priority}`, {
      priority: updated.priority,
    });
    return updated;
  }

  getTasksByPriority(): Record<number, TaskRecord[]> {
    const result: Record<number, TaskRecord[]> = {};
    for (let i = 0; i <= 10; i++) {
      result[i] = [];
    }
    for (const task of this.tasks.values()) {
      const priority = task.priority ?? 5;
      result[priority].push(task);
    }
    return result;
  }

  findByIdempotencyKey(key: string): TaskRecord | undefined {
    return [...this.tasks.values()].find((t) => t.idempotencyKey === key);
  }

  getTaskIdsByUser(userId: string): string[] {
    return this.listByUser(userId).map((t) => t.id);
  }

  markDirty(): void {
    this.dirty = true;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  clearDirty(): void {
    this.dirty = false;
  }

  private moveToDeadLetter(
    taskId: string,
    errorCode: string,
    errorMessage: string,
    failureReason: string
  ): TaskRecord | undefined {
    const existing = this.tasks.get(taskId);
    if (!existing) return undefined;

    const now = Date.now();
    const entry = createDeadLetterEntry({
      task: existing,
      errorCode,
      errorMessage,
      failureReason,
      now,
    });

    this.deadLetterQueue.add(entry);
    this.tasks.delete(taskId);
    this.dirty = true;
    this.eventStore.addEvent(
      taskId,
      'error',
      `Task moved to dead letter queue: ${failureReason}`,
      { errorCode, errorMessage, retryCount: existing.retryCount, maxRetries: existing.maxRetries }
    );
    return entry.task;
  }

  getDeadLetterEntries(): DeadLetterEntry[] {
    return this.deadLetterQueue.getAll();
  }

  getDeadLetterEntry(entryId: string): DeadLetterEntry | undefined {
    return this.deadLetterQueue.get(entryId);
  }

  retryDeadLetter(entryId: string): TaskRecord | undefined {
    const task = this.deadLetterQueue.retry(entryId);
    if (!task) return undefined;

    this.tasks.set(task.id, task);
    this.dirty = true;
    this.eventStore.addEvent(task.id, 'status_change', 'Task retried from dead letter queue', {
      previousStatus: 'failed',
      deadLetterEntryId: entryId,
    });
    return task;
  }

  purgeDeadLetter(): number {
    const count = this.deadLetterQueue.purge();
    this.dirty = true;
    return count;
  }

  deleteDeadLetterEntry(entryId: string): boolean {
    const deleted = this.deadLetterQueue.delete(entryId);
    if (deleted) {
      this.dirty = true;
    }
    return deleted;
  }

  calculateBackoff(retryCount: number): number {
    const base = this.options.retryBaseDelayMs;
    const max = this.options.retryMaxDelayMs;
    const exponential = base * Math.pow(2, retryCount - 1);
    const jitter = Math.random() * base * 0.5;
    return Math.min(exponential + jitter, max);
  }

  addArtifact(
    taskId: string,
    artifact: Omit<TaskArtifact, 'id' | 'createdAt' | 'taskId'>
  ): TaskArtifact {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found.`);

    const newArtifact: TaskArtifact = {
      id: crypto.randomUUID(),
      taskId,
      ...artifact,
      createdAt: Date.now(),
      metadata: artifact.metadata ?? {},
    };

    const existing = this.artifacts.get(taskId) ?? [];
    existing.push(newArtifact);
    this.artifacts.set(taskId, existing);
    this.dirty = true;

    const taskRecord = this.tasks.get(taskId);
    if (taskRecord) {
      taskRecord.resultArtifactIds = [...(taskRecord.resultArtifactIds ?? []), newArtifact.id];
      taskRecord.updatedAt = Date.now();
      taskRecord.version += 1;
    }

    return newArtifact;
  }

  getArtifact(artifactId: string): TaskArtifact | undefined {
    for (const artifacts of this.artifacts.values()) {
      const found = artifacts.find((a) => a.id === artifactId);
      if (found) return found;
    }
    return undefined;
  }

  getArtifactsByTask(taskId: string): TaskArtifact[] {
    return this.artifacts.get(taskId) ?? [];
  }

  updateArtifact(artifactId: string, patch: Partial<TaskArtifact>): TaskArtifact | undefined {
    for (const [taskId, artifacts] of this.artifacts.entries()) {
      const idx = artifacts.findIndex((a) => a.id === artifactId);
      if (idx >= 0) {
        const updated: TaskArtifact = {
          ...artifacts[idx],
          ...patch,
          metadata: { ...artifacts[idx].metadata, ...patch.metadata },
        };
        artifacts[idx] = updated;
        this.dirty = true;

        const task = this.tasks.get(taskId);
        if (task) {
          task.updatedAt = Date.now();
          task.version += 1;
        }
        return updated;
      }
    }
    return undefined;
  }

  deleteArtifact(artifactId: string): boolean {
    for (const [taskId, artifacts] of this.artifacts.entries()) {
      const idx = artifacts.findIndex((a) => a.id === artifactId);
      if (idx >= 0) {
        artifacts.splice(idx, 1);
        this.dirty = true;

        const task = this.tasks.get(taskId);
        if (task) {
          task.resultArtifactIds = (task.resultArtifactIds ?? []).filter((id) => id !== artifactId);
          task.updatedAt = Date.now();
          task.version += 1;
        }
        return true;
      }
    }
    return false;
  }

  getInternalState(): {
    tasks: Map<string, TaskRecord>;
    events: Map<string, TaskEvent[]>;
    deadLetterQueue: Map<string, DeadLetterEntry>;
    artifacts: Map<string, TaskArtifact[]>;
  } {
    return {
      tasks: this.tasks,
      events: this.eventStore.getAllEvents(),
      deadLetterQueue: this.deadLetterQueue.getInternalMap(),
      artifacts: this.artifacts,
    };
  }

  setInternalState(state: {
    tasks: Map<string, TaskRecord>;
    events: Map<string, TaskEvent[]>;
    deadLetterQueue: Map<string, DeadLetterEntry>;
    artifacts: Map<string, TaskArtifact[]>;
  }): void {
    this.tasks = state.tasks;
    this.eventStore.setEvents(state.events);
    this.deadLetterQueue.setInternalMap(state.deadLetterQueue);
    this.artifacts = state.artifacts;
    this.dirty = true;
  }
}

export const defaultTaskStore = new TaskStore();