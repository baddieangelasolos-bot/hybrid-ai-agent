// T13: failed logins counted across all instances. Falls back to the in-memory limit in lib/auth.ts when storage is down.
import { createHash } from 'node:crypto';
import { getDurableStore, type DurableStore } from './durable/store';

const WINDOW_MS = 10 * 60_000;
const MAX_FAILS = 8;
const keyFor = (ip: string) => 'auth/fail/' + createHash('sha256').update(ip).digest('hex').slice(0, 32);

interface Entry { count: number; first: number }
async function read(db: DurableStore, key: string, now: number) {
  const r = await db.get(key);
  if (!r.ok || !r.value) return { ok: r.ok, entry: null as Entry | null, updatedAt: 0, exists: false };
  let entry: Entry | null = null;
  try { entry = JSON.parse(r.value.value) as Entry; } catch { /* start again */ }
  return { ok: true, entry: entry && now - entry.first <= WINDOW_MS ? entry : null, updatedAt: r.value.updatedAt, exists: true };
}

export async function sharedThrottled(ip: string, db: DurableStore | null = getDurableStore(), now = Date.now()): Promise<boolean> {
  if (!db) return false;
  const r = await read(db, keyFor(ip), now);
  return !!r.entry && r.entry.count >= MAX_FAILS;
}

export async function sharedFailure(ip: string, db: DurableStore | null = getDurableStore(), now = Date.now()): Promise<void> {
  if (!db) return;
  const key = keyFor(ip);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await read(db, key, now);
    if (!r.ok) return;
    const value = JSON.stringify(r.entry ? { count: r.entry.count + 1, first: r.entry.first } : { count: 1, first: now });
    const w = r.exists ? await db.cas(key, value, r.updatedAt) : await db.putNew(key, value);
    if (w.ok && Object.values(w.value).includes(true)) return;
  }
}

export async function sharedClear(ip: string, db: DurableStore | null = getDurableStore()): Promise<void> {
  if (db) await db.delete(keyFor(ip));
}
