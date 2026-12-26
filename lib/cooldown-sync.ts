// T10: model cooldowns shared between serverless instances through durable storage. Memory stays the fast path.
// If storage is missing or down, each instance keeps its own cooldowns, as before.
import { getDurableStore, type DurableStore } from './durable/store';
import { absorbClientCooldowns, ledgerSnapshot } from './failover-ledger';

const KEY = 'models/cooldowns';
let pulledAt = 0;

function parse(raw: string): Record<string, number> {
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export async function pullCooldowns(db: DurableStore | null = getDurableStore(), now = Date.now()): Promise<void> {
  if (!db || now - pulledAt < 30_000) return;
  pulledAt = now;
  const r = await db.get(KEY);
  if (r.ok && r.value) absorbClientCooldowns(parse(r.value.value));
}

/** Saves cooldowns longer than a minute (shorter ones are over before another instance would look). */
export async function pushCooldowns(db: DurableStore | null = getDurableStore(), now = Date.now()): Promise<void> {
  if (!db) return;
  const mine = ledgerSnapshot().filter((e) => e.until - now > 60_000);
  if (!mine.length) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await db.get(KEY);
    if (!r.ok) return;
    const all = r.value ? parse(r.value.value) : {};
    let changed = false;
    for (const k of Object.keys(all)) if (all[k] <= now) { delete all[k]; changed = true; }
    for (const e of mine) if (!(all[e.key] >= e.until)) { all[e.key] = e.until; changed = true; }
    if (!changed) return;
    const value = JSON.stringify(all);
    const w = r.value ? await db.cas(KEY, value, r.value.updatedAt) : await db.putNew(KEY, value);
    if (w.ok && Object.values(w.value).includes(true)) return;
  }
}
