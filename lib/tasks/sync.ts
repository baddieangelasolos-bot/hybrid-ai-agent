import { defaultTaskQueue } from './queue';
import type { TaskArtifact, TaskEvent, TaskRecord } from './types';
import { getTaskStorageAdapter, type TaskStorageAdapter, type TaskSnapshot } from './storage-adapter';

/** Narrow view of TaskStore's private maps, used only to save/restore a snapshot. */
interface StoreInternals {
  tasks: Map<string, TaskRecord>;
  events: Map<string, TaskEvent[]>;
  artifacts: Map<string, TaskArtifact[]>;
}

let storageAdapter: TaskStorageAdapter | null = null;
let initialized = false;

function exportSnapshot(): TaskSnapshot {
  const s = defaultTaskQueue.getStore() as unknown as StoreInternals;
  const tasks = [...s.tasks.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 500);
  const events: Record<string, TaskEvent[]> = {};
  const artifacts: Record<string, TaskArtifact[]> = {};
  for (const t of tasks) {
    events[t.id] = (s.events.get(t.id) ?? []).slice(-200);
    const a = s.artifacts.get(t.id);
    if (a && a.length) artifacts[t.id] = a;
  }
  return { savedAt: Date.now(), tasks, events, artifacts, version: 1 };
}

function importSnapshot(snap: Partial<TaskSnapshot>): void {
  const store = defaultTaskQueue.getStore();
  const s = store as unknown as StoreInternals;
  s.tasks = new Map((snap.tasks ?? []).map((t) => [t.id, t]));
  s.events = new Map(Object.entries(snap.events ?? {}));
  s.artifacts = new Map(Object.entries(snap.artifacts ?? {}));
  store.clearDirty();
}

async function getAdapter(): Promise<TaskStorageAdapter> {
  if (!storageAdapter) {
    storageAdapter = await getTaskStorageAdapter();
  }
  return storageAdapter;
}

/**
 * Durable persistence for the task engine.
 *
 * Uses Google Drive (if configured) or Vercel KV (if configured) or in-memory only.
 * The whole task store is saved as one JSON snapshot and reloaded at the start of every request.
 */
export async function syncIn(): Promise<void> {
  const adapter = await getAdapter();
  if (!adapter.isConfigured()) return;
  
  const store = defaultTaskQueue.getStore();
  if (store.isDirty()) return; // unsaved local changes win; they get saved by syncOut
  
  try {
    const snapshot = await adapter.load();
    if (snapshot) {
      importSnapshot(snapshot);
    }
  } catch (e) {
    console.error(`[tasks:${adapter.getType()}] could not load:`, e instanceof Error ? e.message : e);
  }
}

export async function syncOut(): Promise<void> {
  const adapter = await getAdapter();
  if (!adapter.isConfigured()) return;
  
  const store = defaultTaskQueue.getStore();
  if (!store.isDirty()) return;
  
  try {
    const snap = exportSnapshot();
    await adapter.save(snap);
    store.clearDirty();
  } catch (e) {
    console.error(`[tasks:${adapter.getType()}] could not save:`, e instanceof Error ? e.message : e);
  }
}

/** Wrap a route handler so the task store is loaded before it runs and saved after it. */
export function synced<A extends unknown[]>(fn: (...args: A) => Promise<Response>): (...args: A) => Promise<Response> {
  return async (...args: A) => {
    await syncIn();
    try {
      return await fn(...args);
    } finally {
      await syncOut();
    }
  };
}

/** Force a sync cycle (load then save if dirty) - useful for testing/manual sync */
export async function forceSync(): Promise<void> {
  await syncIn();
  await syncOut();
}