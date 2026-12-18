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
  return persist(facts.map((f) => (f.id === id ? { ...f, fact: text, ts: Date.now(), source: 'you' as const } : f)));
}

export async function deleteFact(id: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  return persist(facts.filter((f) => f.id !== id));
}

// --- categories, similarity, retrieval (T39) ---------------------------------------------------------------------
export const MEMORY_KINDS = ['preference', 'profile', 'project', 'decision', 'summary', 'working', 'other'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export const KIND_LABEL: Record<MemoryKind, string> = {
  preference: 'Preference',
  profile: 'About you',
  project: 'Project',
  decision: 'Decision',
  summary: 'Chat summary',
  working: 'Temporary',
  other: 'Other',
};
/** Temporary notes live one day, everything else stays until you remove it. */
export const WORKING_TTL_MS = 24 * 3600_000;
const MAX_PROMPT_FACTS = 12;
const MAX_PROMPT_CHARS = 1800;

export const kindOf = (tag: string): MemoryKind => ((MEMORY_KINDS as readonly string[]).includes(tag) ? (tag as MemoryKind) : 'other');
export const isExpired = (f: MemoryFact, now = Date.now()) => f.expires !== undefined && f.expires <= now;

const SECRET_LIKE = /(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|nvapi-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|(?:password|passwd|secret|token|api[_ -]?key)\s*(?:is|=|:)\s*\S{6,})/i;
/** Second line of defence in the browser (the server tool schema already refuses secrets). */
export const looksLikeSecret = (text: string) => SECRET_LIKE.test(text);

const STOP = new Set('the and for are was were with that this from have has had you your yours his her its our their not but can will would should could about into over than then them they what when where which while who whom how why all any each more most some such only own same too very just also use uses used like want wants need needs please make made get got'.split(' '));
export function tokens(text: string): string[] {
  return [...new Set(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}
/** 0..1 overlap of the words in two sentences (Jaccard). */
export function similarity(a: string, b: string): number {
  const x = new Set(tokens(a));
  const y = new Set(tokens(b));
  if (x.size === 0 || y.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase() ? 1 : 0;
  let hit = 0;
  for (const t of x) if (y.has(t)) hit++;
  return hit / (x.size + y.size - hit);
}

export function sharedWords(a: string, b: string): number {
  const y = new Set(tokens(b));
  return tokens(a).filter((t) => y.has(t)).length;
}

/**
 * Picks the facts worth sending with THIS message: relevant to what you just wrote, long-term preferences first, a few recent ones, never expired
 * temporary notes, capped by count and size. (Before: always the 10 newest.)
 */
export function selectFactsForPrompt(facts: MemoryFact[], query: string, opts: { max?: number; maxChars?: number; now?: number } = {}): string[] {
  const now = opts.now ?? Date.now();
  const max = opts.max ?? MAX_PROMPT_FACTS;
  const q = tokens(query);
  const scored = facts
    .filter((f) => !isExpired(f, now))
    .map((f) => {
      const ft = new Set(tokens(f.fact));
      const overlap = q.length ? q.filter((t) => ft.has(t)).length / Math.min(q.length, 6) : 0;
      const kind = kindOf(f.tag);
      const base = kind === 'preference' || kind === 'profile' ? 1.2 : kind === 'decision' || kind === 'project' ? 0.6 : kind === 'working' ? 0.8 : 0.3;
      const ageDays = Math.max(0, (now - f.ts) / 86_400_000);
      const recency = 1 / (1 + ageDays / 30);
      return { f, kind, score: overlap * 3 + base + recency * 0.7 };
    })
    .sort((a, b) => b.score - a.score);
  const out: string[] = [];
  let chars = 0;
  for (const { f, kind } of scored) {
    if (out.length >= max) break;
    const line = kind === 'preference' || kind === 'profile' || kind === 'other' ? f.fact : '[' + KIND_LABEL[kind].toLowerCase() + '] ' + f.fact;
    if (chars + line.length > (opts.maxChars ?? MAX_PROMPT_CHARS)) continue;
    out.push(line);
    chars += line.length;
  }
  return out;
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
  /** Already stored (same or almost the same words): nothing was written. */
  alreadyKnown?: boolean;
  /** The older, similar preference that this one replaced (newer wins). */
  replaced?: string;
  /** Temporary notes expire after this many hours. */
  expiresInHours?: number;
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
  input: { id?: string; fact: string; tag?: string; ts?: number; source?: 'you' | 'edith' },
  io: MemoryIO = realIO,
): Promise<{ result: VerifiedSave; facts?: MemoryFact[] }> {
  const text = input.fact.trim();
  if (text.length < 3 || text.length > 300) return { result: { saved: false, error: 'The fact must be 3 to 300 characters.' } };
  if (looksLikeSecret(text)) return { result: { saved: false, error: 'Refused: the text looks like a password, key or token. Secrets are never stored in memory.' } };
  const id = input.id ?? crypto.randomUUID();
  const kind = kindOf(input.tag ?? 'other');
  const ts = input.ts ?? Date.now();
  try {
    const loaded = await io.load();
    const before = loaded.filter((f) => !isExpired(f, ts));
    const norm = text.toLowerCase();
    // Same id, same words, or almost the same words: already known, nothing to write.
    const dup = before.find((f) => f.id === id || f.fact.trim().toLowerCase() === norm || similarity(f.fact, text) >= 0.85);
    if (dup) return { result: { saved: true, id: dup.id, fact: dup.fact, tag: dup.tag, ts: dup.ts, storedOn: 'device', syncPending: false, alreadyKnown: true }, facts: loaded };
    // A long-term preference/profile fact that says something similar but different replaces the older one (newer wins) and says so.
    const old = kind === 'preference' || kind === 'profile' ? before.find((f) => kindOf(f.tag) === kind && sharedWords(f.fact, text) >= 2 && similarity(f.fact, text) >= 0.25) : undefined;
    const next: MemoryFact = { id, fact: text, tag: kind, ts, source: input.source ?? 'edith', ...(kind === 'working' ? { expires: ts + WORKING_TTL_MS } : {}) };
    const r = await io.save([next, ...before.filter((f) => f !== old)].slice(0, MAX_FACTS));
    if (!r.ok) return { result: { saved: false, error: 'The write did not complete.' } };
    const after = await io.load();
    if (!after.some((f) => f.id === id && f.fact === text)) return { result: { saved: false, error: 'The fact could not be read back after saving, so it was not counted as saved.' } };
    return {
      result: { saved: true, id, fact: text, tag: kind, ts, storedOn: r.mode === 'drive' ? 'drive' : 'device', syncPending: r.queued, ...(old ? { replaced: old.fact } : {}), ...(next.expires ? { expiresInHours: 24 } : {}) },
      facts: after,
    };
  } catch (e) {
    return { result: { saved: false, error: 'Saving failed: ' + (e instanceof Error ? e.message : 'unknown error') } };
  }
}
