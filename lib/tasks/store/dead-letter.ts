import { type DeadLetterEntry, type TaskRecord } from '../types';

export interface MoveToDeadLetterInput {
  task: TaskRecord;
  errorCode: string;
  errorMessage: string;
  failureReason: string;
  now?: number;
}

export function createDeadLetterEntry(input: MoveToDeadLetterInput): DeadLetterEntry {
  const now = input.now ?? Date.now();
  return {
    id: crypto.randomUUID(),
    task: { ...input.task, status: 'failed', updatedAt: now, version: input.task.version + 1 },
    failureReason: input.failureReason,
    errorCode: input.errorCode,
    errorMessage: input.errorMessage,
    retryCount: input.task.retryCount,
    maxRetries: input.task.maxRetries,
    failedAt: now,
    createdAt: input.task.createdAt,
  };
}

export class DeadLetterQueue {
  private queue: Map<string, DeadLetterEntry> = new Map();

  add(entry: DeadLetterEntry): void {
    this.queue.set(entry.id, entry);
  }

  get(entryId: string): DeadLetterEntry | undefined {
    return this.queue.get(entryId);
  }

  getAll(): DeadLetterEntry[] {
    return [...this.queue.values()].sort((a, b) => b.failedAt - a.failedAt);
  }

  delete(entryId: string): boolean {
    return this.queue.delete(entryId);
  }

  retry(entryId: string): TaskRecord | undefined {
    const entry = this.queue.get(entryId);
    if (!entry) return undefined;

    const now = Date.now();
    const task: TaskRecord = {
      ...entry.task,
      status: 'queued',
      retryCount: 0,
      nextRetryAt: undefined,
      errorCode: undefined,
      errorMessage: undefined,
      updatedAt: now,
      version: entry.task.version + 1,
    };

    this.queue.delete(entryId);
    return task;
  }

  purge(): number {
    const count = this.queue.size;
    this.queue.clear();
    return count;
  }

  get size(): number {
    return this.queue.size;
  }

  clear(): void {
    this.queue.clear();
  }

  getInternalMap(): Map<string, DeadLetterEntry> {
    return this.queue;
  }

  setInternalMap(queue: Map<string, DeadLetterEntry>): void {
    this.queue = new Map(queue);
  }
}

export const deadLetterQueue = new DeadLetterQueue();