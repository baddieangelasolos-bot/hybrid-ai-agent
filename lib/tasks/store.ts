import type { TaskRecord } from './types';

/**
 * Replaceable task store. The default is in-memory (fine for one warm serverless
 * instance); a durable adapter (database, KV) can be plugged in with
 * configureTaskStore without touching the engine. Snapshots give the free-tier
 * deployment a durable copy through the app's existing client storage.
 */
export interface TaskStore {
  all(): Promise<TaskRecord[]>;
  get(id: string): Promise<TaskRecord | null>;
  save(record: TaskRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

export class InMemoryTaskStore implements TaskStore {
  private map = new Map<string, TaskRecord>();

  async all(): Promise<TaskRecord[]> {
    return [...this.map.values()];
  }

  async get(id: string): Promise<TaskRecord | null> {
    return this.map.get(id) ?? null;
  }

  async save(record: TaskRecord): Promise<void> {
    this.map.set(record.id, record);
  }

  async delete(id: string): Promise<void> {
    this.map.delete(id);
  }
}

let active: TaskStore = new InMemoryTaskStore();

export function taskStore(): TaskStore {
  return active;
}

export function configureTaskStore(store: TaskStore): void {
  active = store;
}

export function snapshotTasks(records: TaskRecord[]): string {
  return JSON.stringify({ version: 1, savedAt: Date.now(), tasks: records });
}

/** Restores a snapshot; never overwrites a newer local copy of the same task. */
export async function restoreSnapshot(raw: string): Promise<{ restored: number; skipped: number }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Snapshot is not valid JSON.');
  }
  const obj = parsed as { version?: number; tasks?: unknown };
  if (obj.version !== 1 || !Array.isArray(obj.tasks)) throw new Error('Snapshot has an unsupported shape.');
  let restored = 0;
  let skipped = 0;
  for (const rawTask of obj.tasks) {
    const t = rawTask as TaskRecord;
    if (!t || typeof t.id !== 'string' || typeof t.status !== 'string') {
      skipped += 1;
      continue;
    }
    const existing = await active.get(t.id);
    if (existing && existing.updatedAt >= t.updatedAt) {
      skipped += 1;
      continue;
    }
    await active.save(t);
    restored += 1;
  }
  return { restored, skipped };
}
