import type { ResearchSession, ResearchSessionSnapshot, ResearchSessionStorageAdapter } from './session-storage';
import { getResearchSessionStorageAdapter } from './session-storage';

const sessions = new Map<string, ResearchSession>();

let storageAdapter: ResearchSessionStorageAdapter | null = null;
let initialized = false;

function exportSnapshot(): ResearchSessionSnapshot {
  const allSessions = [...sessions.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 500);
  return { savedAt: Date.now(), sessions: allSessions, version: 1 };
}

function importSnapshot(snap: Partial<ResearchSessionSnapshot>): void {
  sessions.clear();
  for (const session of snap.sessions ?? []) {
    sessions.set(session.id, session);
  }
}

async function getAdapter(): Promise<ResearchSessionStorageAdapter> {
  if (!storageAdapter) {
    storageAdapter = await getResearchSessionStorageAdapter();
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
    console.error(`[research:${adapter.getType()}] could not load:`, e instanceof Error ? e.message : e);
  }
}

export async function syncOut(): Promise<void> {
  const adapter = await getAdapter();
  if (!adapter.isConfigured()) return;

  try {
    const snap = exportSnapshot();
    await adapter.save(snap);
  } catch (e) {
    console.error(`[research:${adapter.getType()}] could not save:`, e instanceof Error ? e.message : e);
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

export function getSessions(): Map<string, ResearchSession> {
  return sessions;
}

export function getSession(id: string): ResearchSession | undefined {
  return sessions.get(id);
}

export function setSession(session: ResearchSession): void {
  sessions.set(session.id, session);
}

export function deleteSession(id: string): boolean {
  return sessions.delete(id);
}

export function listSessionsByUser(userId: string): ResearchSession[] {
  return [...sessions.values()].filter(s => s.userId === userId);
}

export function exportSnapshotForTesting(): ResearchSessionSnapshot {
  return exportSnapshot();
}

export function importSnapshotForTesting(snap: Partial<ResearchSessionSnapshot>): void {
  importSnapshot(snap);
}