import { storage } from './storage';
import type { MemoryFact } from './types';

const KEY = 'memory/facts';
const MAX_FACTS = 200;

export async function loadFacts(): Promise<MemoryFact[]> {
  const res = await storage.load<MemoryFact[]>(KEY);
  return Array.isArray(res.value) ? res.value : [];
}

/** Pure dedupe + merge; exported for tests. Returns the unchanged array when the fact is a duplicate. */
export function mergeFact(facts: MemoryFact[], input: { id?: string; fact: string; tag?: string; ts?: number }): { facts: MemoryFact[]; added: MemoryFact | null } {
  const text = input.fact.trim();
  if (!text) return { facts, added: null };
  const normalized = text.toLowerCase();
  if (facts.some((f) => f.fact.trim().toLowerCase() === normalized || (input.id !== undefined && f.id === input.id))) return { facts, added: null };
  const added: MemoryFact = {
    id: input.id ?? crypto.randomUUID(),
    fact: text,
    tag: input.tag ?? 'other',
    ts: input.ts ?? Date.now(),
  };
  return { facts: [added, ...facts].slice(0, MAX_FACTS), added };
}

async function persistAndVerify(next: MemoryFact[]): Promise<MemoryFact[]> {
  const trimmed = next.slice(0, MAX_FACTS);
  await storage.save(KEY, trimmed);
  const readBack = await storage.load<MemoryFact[]>(KEY);
  const saved = Array.isArray(readBack.value) ? readBack.value : [];
  const ids = new Set(saved.map((f) => f.id));
  const missing = trimmed.filter((f) => !ids.has(f.id));
  if (missing.length > 0) throw new Error('Memory write could not be verified after saving (read-back failed).');
  return saved.length >= trimmed.length ? saved : trimmed;
}

export async function addFact(input: { id?: string; fact: string; tag?: string; ts?: number }): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const { facts: next, added } = mergeFact(facts, input);
  if (!added) return facts;
  return persistAndVerify(next);
}

/** Edit = same id, new text (delete + add with the same id, kept in place). */
export async function updateFact(id: string, fact: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const text = fact.trim();
  if (!text) return facts;
  return persistAndVerify(facts.map((f) => (f.id === id ? { ...f, fact: text, ts: Date.now() } : f)));
}

export async function deleteFact(id: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  return persistAndVerify(facts.filter((f) => f.id !== id));
}

export function factsForPrompt(facts: MemoryFact[], max = 10): string[] {
  return [...facts]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, max)
    .map((f) => f.fact);
}
