import { storage } from './storage';
import type { MemoryFact } from './types';

const KEY = 'memory/facts';
const MAX_FACTS = 200;

export interface MemorySource {
  id: string;
  type: 'user' | 'agent' | 'system' | 'task';
  createdAt: number;
}

export interface VerifiedMemoryFact extends MemoryFact {
  source?: MemorySource;
}

async function persist(facts: MemoryFact[]): Promise<MemoryFact[]> {
  const trimmed = facts.slice(0, MAX_FACTS);
  await storage.save(KEY, trimmed);
  // Verify write by reading back
  const verification = await loadFacts();
  if (verification.length !== trimmed.length) {
    throw new Error('Memory write verification failed: read-back count mismatch');
  }
  return trimmed;
}

export async function loadFacts(): Promise<MemoryFact[]> {
  const res = await storage.load<MemoryFact[]>(KEY);
  return Array.isArray(res.value) ? res.value : [];
}

export async function addFact(input: { id?: string; fact: string; tag?: string; ts?: number; source?: 'user' | 'agent' | 'system' | 'task' }): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const normalized = input.fact.trim().toLowerCase();

  // Deduplication: skip if exact same fact text already exists, or same id
  if (facts.some((f) => f.fact.trim().toLowerCase() === normalized || (input.id !== undefined && f.id === input.id))) return facts;

  const next: MemoryFact = {
    id: input.id ?? crypto.randomUUID(),
    fact: input.fact.trim(),
    tag: input.tag ?? 'other',
    ts: input.ts ?? Date.now(),
    ...(input.source ? { source: { id: crypto.randomUUID(), type: input.source, createdAt: Date.now() } as any } : {}),
  };

  const updated = await persist([next, ...facts]);

  // Verify the fact was actually persisted
  const persisted = updated.find((f) => f.id === next.id);
  if (!persisted) {
    throw new Error('Memory write verification failed: fact not found after persist');
  }

  return updated;
}

/** Edit = same id, new text (delete + add with the same id, kept in place). */
export async function updateFact(id: string, fact: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const text = fact.trim();
  if (!text) return facts;

  const updated = await persist(
    facts.map((f) => (f.id === id ? { ...f, fact: text, ts: Date.now() } : f))
  );

  // Verify the fact was updated
  const persisted = updated.find((f) => f.id === id);
  if (!persisted || persisted.fact !== text) {
    throw new Error('Memory write verification failed: fact not updated');
  }

  return updated;
}

export async function deleteFact(id: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const before = facts.length;

  const updated = await persist(facts.filter((f) => f.id !== id));

  // Verify deletion happened
  if (updated.length !== before - 1 && before > 0) {
    throw new Error('Memory write verification failed: deletion did not reduce fact count');
  }

  return updated;
}

export function factsForPrompt(facts: MemoryFact[], max = 10): string[] {
  return [...facts]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, max)
    .map((f) => f.fact);
}

/** Returns facts sorted by recency with tags for inspection */
export async function getMemoryInsights(): Promise<{ facts: MemoryFact[]; tags: Record<string, number>; total: number }> {
  const facts = await loadFacts();
  const tags: Record<string, number> = {};
  for (const f of facts) {
    tags[f.tag] = (tags[f.tag] ?? 0) + 1;
  }
  return {
    facts: [...facts].sort((a, b) => b.ts - a.ts),
    tags,
    total: facts.length,
  };
}

export async function searchFacts(query: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const q = query.toLowerCase();
  return facts.filter((f) => f.fact.toLowerCase().includes(q)).sort((a, b) => b.ts - a.ts);
}
