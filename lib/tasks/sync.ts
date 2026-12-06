import { DriveError, driveConfigured, driveGet, drivePut } from '../drive';
import { defaultTaskQueue } from './queue';
import type { TaskArtifact, TaskEvent, TaskRecord } from './types';

/** Narrow view of TaskStore's private maps, used only to save/restore a snapshot. */
interface StoreInternals {
  tasks: Map<string, TaskRecord>;
  events: Map<string, TaskEvent[]>;
  artifacts: Map<string, TaskArtifact[]>;
}

interface Snapshot {
  savedAt: number;
  tasks: TaskRecord[];
  events: Record<string, TaskEvent[]>;
  artifacts: Record<string, TaskArtifact[]>;
}

function exportSnapshot(): Snapshot {
  const s = defaultTaskQueue.getStore() as unknown as StoreInternals;
  const tasks = [...s.tasks.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 500); // keep the file small
  const events: Record<string, TaskEvent[]> = {};
  const artifacts: Record<string, TaskArtifact[]> = {};
  for (const t of tasks) {
    events[t.id] = (s.events.get(t.id) ?? []).slice(-200);
    const a = s.artifacts.get(t.id);
    if (a && a.length) artifacts[t.id] = a;
  }
  return { savedAt: Date.now(), tasks, events, artifacts };
}

function importSnapshot(snap: Partial<Snapshot>): void {
  const store = defaultTaskQueue.getStore();
  const s = store as unknown as StoreInternals;
  s.tasks = new Map((snap.tasks ?? []).map((t) => [t.id, t]));
  s.events = new Map(Object.entries(snap.events ?? {}));
  s.artifacts = new Map(Object.entries(snap.artifacts ?? {}));
  store.clearDirty();
}

/**
 * Durable persistence for the task engine.
 *
 * Vercel functions are stateless: memory is lost between requests and differs per instance.
 * When Google Drive is connected, the whole task store is saved as one JSON snapshot and
 * reloaded at the start of every request. Without Drive it stays in memory (best effort).
 */
const KEY = 'tasks/snapshot';
const REFRESH_MS = 2000;

let loadedAt = 0;
let lastSnapshotTime = 0;

export async function syncIn(): Promise<void> {
  if (!driveConfigured()) return;
  const store = defaultTaskQueue.getStore();
  if (store.isDirty()) return; // unsaved local changes win; they get saved by syncOut
  if (Date.now() - loadedAt < REFRESH_MS) return;
  try {
    const { value, updatedAt } = await driveGet(KEY);
    loadedAt = Date.now();
    if (updatedAt && updatedAt <= lastSnapshotTime) return; // nothing newer than what we hold
    importSnapshot(JSON.parse(value) as Partial<Snapshot>);
    lastSnapshotTime = updatedAt;
  } catch (e) {
    if (e instanceof DriveError && e.code === 'not-found') {
      loadedAt = Date.now(); // first run: nothing saved yet
      return;
    }
    console.error('[tasks] could not load from Drive:', e instanceof Error ? e.message : e);
  }
}

export async function syncOut(): Promise<void> {
  if (!driveConfigured()) return;
  const store = defaultTaskQueue.getStore();
  if (!store.isDirty()) return;
  try {
    const snap = exportSnapshot();
    await drivePut(KEY, JSON.stringify(snap), snap.savedAt);
    lastSnapshotTime = snap.savedAt;
    store.clearDirty();
  } catch (e) {
    console.error('[tasks] could not save to Drive:', e instanceof Error ? e.message : e);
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
