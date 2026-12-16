import { storage } from './storage';
import type { MemoryFact } from './types';

const KEY = 'memory/facts';
const MAX_FACTS = 200;

export async function loadFacts(): Promise<MemoryFact[]> {
  const res = await storage.load<MemoryFact[]>(KEY);
  return Array.isArray(res.value) ? res.value : [];
}

async function persist(facts: MemoryFact[]): Promise<MemoryFact[]> {
  const trimmed = facts.slice(0, MAX_FACTS);
  await storage.save(KEY, trimmed);
  return trimmed;
}

export async function addFact(input: { id?: string; fact: string; tag?: string; ts?: number }): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const normalized = input.fact.trim().toLowerCase();
  if (facts.some((f) => f.fact.trim().toLowerCase() === normalized || (input.id !== undefined && f.id === input.id))) return facts;
  const next: MemoryFact = {
    id: input.id ?? crypto.randomUUID(),
    fact: input.fact.trim(),
    tag: input.tag ?? 'other',
    ts: input.ts ?? Date.now(),
  };
  return persist([next, ...facts]);
}

/** Edit = same id, new text (delete + add with the same id, kept in place). */
export async function updateFact(id: string, fact: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const text = fact.trim();
  if (!text) return facts;
  return persist(facts.map((f) => (f.id === id ? { ...f, fact: text, ts: Date.now() } : f)));
}

export async function deleteFact(id: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  return persist(facts.filter((f) => f.id !== id));
}

export function factsForPrompt(facts: MemoryFact[], max = 10): string[] {
  return [...facts]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, max)
    .map((f) => f.fact);
}

export interface VerifiedSave {
  saved: boolean;
  id?: string;
  fact?: string;
  tag?: string;
  ts?: number;
  /** Where the write landed: Google Drive, or this device only (Drive sync pending). */
  storedOn?: 'drive' | 'device';
  syncPending?: boolean;
  error?: string;
}

export interface MemoryIO {
  load(): Promise<MemoryFact[]>;
  save(facts: MemoryFact[]): Promise<{ ok: boolean; mode: 'drive' | 'local'; queued: boolean }>;
}

const realIO: MemoryIO = { load: loadFacts, save: (facts) => storage.save(KEY, facts) };

/**
 * Saves one fact and reports success only after the write completed AND the fact was read back from storage.
 * Safe to retry: the same id or the same text is never stored twice.
 */
export async function saveFactVerified(
  input: { id?: string; fact: string; tag?: string; ts?: number },
  io: MemoryIO = realIO,
): Promise<{ result: VerifiedSave; facts?: MemoryFact[] }> {
  const text = input.fact.trim();
  if (text.length < 3 || text.length > 300) return { result: { saved: false, error: 'The fact must be 3 to 300 characters.' } };
  const id = input.id ?? crypto.randomUUID();
  try {
    const before = await io.load();
    const norm = text.toLowerCase();
    const dup = before.find((f) => f.id === id || f.fact.trim().toLowerCase() === norm);
    if (dup) return { result: { saved: true, id: dup.id, fact: dup.fact, tag: dup.tag, ts: dup.ts, storedOn: 'device', syncPending: false }, facts: before };
    const next: MemoryFact = { id, fact: text, tag: input.tag ?? 'other', ts: input.ts ?? Date.now() };
    const r = await io.save([next, ...before].slice(0, MAX_FACTS));
    if (!r.ok) return { result: { saved: false, error: 'The write did not complete.' } };
    const after = await io.load();
    if (!after.some((f) => f.id === id && f.fact === text)) return { result: { saved: false, error: 'The fact could not be read back after saving, so it was not counted as saved.' } };
    return {
      result: { saved: true, id, fact: text, tag: next.tag, ts: next.ts, storedOn: r.mode === 'drive' ? 'drive' : 'device', syncPending: r.queued },
      facts: after,
    };
  } catch (e) {
    return { result: { saved: false, error: 'Saving failed: ' + (e instanceof Error ? e.message : 'unknown error') } };
  }
}
