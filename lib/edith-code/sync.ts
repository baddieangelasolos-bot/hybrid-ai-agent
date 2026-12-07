import { edithCodeManager } from './manager';
import type { CodeSession, CodeFileChange, CodeAction } from './manager';
import { getCodeSessionStorageAdapter, type CodeSessionStorageAdapter, type CodeSessionSnapshot } from './storage-adapter';

let storageAdapter: CodeSessionStorageAdapter | null = null;
let initialized = false;

function exportSnapshot(): CodeSessionSnapshot {
  const sessions = edithCodeManager.listSessions('');
  const fileChanges: Record<string, CodeFileChange[]> = {};
  const actions: Record<string, CodeAction[]> = {};

  for (const session of sessions) {
    fileChanges[session.id] = edithCodeManager.getFileChanges(session.id);
    actions[session.id] = edithCodeManager.getActions(session.id);
  }

  return {
    savedAt: Date.now(),
    sessions,
    fileChanges,
    actions,
    version: 1,
  };
}

function importSnapshot(snap: Partial<CodeSessionSnapshot>): void {
  if (snap.sessions) {
    for (const session of snap.sessions) {
      const existing = edithCodeManager.getSession(session.id);
      if (!existing || session.updatedAt > existing.updatedAt) {
        (edithCodeManager as any).sessions.set(session.id, session);
      }
    }
  }
  if (snap.fileChanges) {
    for (const [sessionId, changes] of Object.entries(snap.fileChanges)) {
      (edithCodeManager as any).fileChanges.set(sessionId, changes);
    }
  }
  if (snap.actions) {
    for (const [sessionId, acts] of Object.entries(snap.actions)) {
      (edithCodeManager as any).actions.set(sessionId, acts);
    }
  }
}

async function getAdapter(): Promise<CodeSessionStorageAdapter> {
  if (!storageAdapter) {
    storageAdapter = await getCodeSessionStorageAdapter();
  }
  return storageAdapter;
}

export async function syncIn(): Promise<void> {
  const adapter = await getAdapter();
  if (!adapter.isConfigured()) return;

  try {
    const snapshot = await adapter.load();
    if (snapshot) {
      importSnapshot(snapshot);
    }
  } catch (e) {
    console.error(`[edith-code:${adapter.getType()}] could not load:`, e instanceof Error ? e.message : e);
  }
}

export async function syncOut(): Promise<void> {
  const adapter = await getAdapter();
  if (!adapter.isConfigured()) return;

  try {
    const snap = exportSnapshot();
    await adapter.save(snap);
  } catch (e) {
    console.error(`[edith-code:${adapter.getType()}] could not save:`, e instanceof Error ? e.message : e);
  }
}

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

export async function forceSync(): Promise<void> {
  await syncIn();
  await syncOut();
}