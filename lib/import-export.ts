'use client';

import { loadFacts, mergeFact } from './memory';
import { PROFILE_KEY, DEFAULT_PROFILE, type UserProfile } from './profile';
import { storage } from './storage';
import { THREAD_INDEX_KEY, compactForSave, listThreads, threadKey, type ThreadMeta } from './threads';
import type { MemoryFact } from './types';

/** Keys whose values are never imported: credentials and session material stay out of backups. */
const SECRET_KEY_RE = /secret|token|password|passphrase|cookie|authorization|api[-_]?key|credential|sessionid/i;

export function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(k)) continue;
      out[k] = stripSecrets(v);
    }
    return out;
  }
  return value;
}

export interface ParsedExport {
  version: number;
  exportedAt: string | null;
  threads: { meta: ThreadMeta; messages: unknown[] }[];
  memory: MemoryFact[];
  profile: Partial<UserProfile> | null;
}

export type ParseResult = { ok: true; data: ParsedExport } | { ok: false; error: string };

export function parseExport(raw: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  const obj = parsed as Record<string, unknown> | null;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.threads)) return { ok: false, error: 'This does not look like a Hybrid AI export file.' };
  const version = typeof obj.version === 'number' ? obj.version : 1;
  if (version > 2) return { ok: false, error: 'This export was made by a newer app version (' + version + '); update the app first.' };
  const cleaned = stripSecrets(obj) as Record<string, unknown>;
  const threads = (cleaned.threads as { meta?: ThreadMeta; messages?: unknown[] }[])
    .filter((t) => t && typeof t === 'object' && t.meta && typeof t.meta.id === 'string' && Array.isArray(t.messages))
    .map((t) => ({ meta: t.meta as ThreadMeta, messages: t.messages ?? [] }));
  return {
    ok: true,
    data: {
      version,
      exportedAt: typeof cleaned.exportedAt === 'string' ? cleaned.exportedAt : null,
      threads,
      memory: Array.isArray(cleaned.memory) ? (cleaned.memory as MemoryFact[]) : [],
      profile: cleaned.profile && typeof cleaned.profile === 'object' ? (cleaned.profile as Partial<UserProfile>) : null,
    },
  };
}

export interface ImportReport {
  added: number;
  updated: number;
  skipped: number;
  conflicts: string[];
  factsAdded: number;
  profileApplied: boolean;
}

/**
 * Merges an export into local storage. Conflicts (same thread id on both sides) keep the
 * newer record by updatedAt; nothing is deleted. Report every decision honestly.
 */
export async function importExport(data: ParsedExport): Promise<ImportReport> {
  const report: ImportReport = { added: 0, updated: 0, skipped: 0, conflicts: [], factsAdded: 0, profileApplied: false };
  const index = await listThreads();
  const byId = new Map(index.map((t) => [t.id, t]));
  const nextIndex = [...index];

  for (const t of data.threads) {
    const existing = byId.get(t.meta.id);
    if (existing) {
      const importedNewer = (t.meta.updatedAt ?? 0) > (existing.updatedAt ?? 0);
      if (importedNewer) {
        await storage.save(threadKey(t.meta.id), compactForSave(t.messages as never[]));
        const idx = nextIndex.findIndex((x) => x.id === t.meta.id);
        nextIndex[idx] = { ...existing, ...t.meta };
        report.updated += 1;
        report.conflicts.push((t.meta.title || t.meta.id) + ' (updated from backup)');
      } else {
        report.skipped += 1;
        report.conflicts.push((t.meta.title || t.meta.id) + ' (kept the newer local copy)');
      }
    } else {
      await storage.save(threadKey(t.meta.id), compactForSave(t.messages as never[]));
      nextIndex.push(t.meta);
      report.added += 1;
    }
  }
  nextIndex.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  await storage.save(THREAD_INDEX_KEY, nextIndex.slice(0, 500));

  const facts = await loadFacts();
  let factList = facts;
  for (const f of data.memory) {
    if (!f || typeof f.fact !== 'string' || !f.fact.trim()) continue;
    const merged = mergeFact(factList, { fact: f.fact.trim().slice(0, 400), tag: typeof f.tag === 'string' ? f.tag : undefined, ts: typeof f.ts === 'number' ? f.ts : undefined });
    factList = merged.facts;
    if (merged.added) report.factsAdded += 1;
  }
  await storage.save('memory/facts', factList);

  if (data.profile) {
    const current = (await storage.load<UserProfile>(PROFILE_KEY)).value ?? DEFAULT_PROFILE;
    await storage.save(PROFILE_KEY, { ...current, ...data.profile });
    report.profileApplied = true;
  }
  return report;
}
