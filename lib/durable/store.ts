// Durable key-value storage adapter (T09). The rest of the app talks to `DurableStore`, never to a database directly,
// so the database can be replaced. The first real store is Cloudflare D1 (owner's choice, Q3), reached through
// Cloudflare's web API with a token that has the "D1 Edit" permission. Every call returns a result object; nothing here
// throws, so a down database degrades safely (callers keep using device storage / Drive and say so).
// Free-plan limits checked 2026-12-21: 500 MB per database, 5 million rows read and 100,000 rows written per day (queries
// fail after that until 00:00 UTC). Never call this unlimited.
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from '../safe-fetch';

export type Res<T> = { ok: true; value: T } | { ok: false; error: string };
export interface DurableItem {
  key: string;
  value: string;
  updatedAt: number;
}
export interface DurableStore {
  readonly kind: string;
  get(key: string): Promise<Res<DurableItem | null>>;
  put(key: string, value: string): Promise<Res<{ updatedAt: number }>>;
  delete(key: string): Promise<Res<boolean>>;
  /** Insert only when the key does not exist yet (first writer wins). Used to dedupe events and idempotency keys. */
  putNew(key: string, value: string): Promise<Res<{ created: boolean; updatedAt: number }>>;
  /** Replace only when the stored updatedAt still equals `expected` (compare-and-swap). `swapped` is false when someone else changed it first. */
  cas(key: string, value: string, expected: number): Promise<Res<{ swapped: boolean; updatedAt: number }>>;
  list(prefix: string, limit?: number): Promise<Res<{ key: string; updatedAt: number }[]>>;
  /** A cheap round trip: tells the Health screen whether the store answers. */
  health(): Promise<Res<{ rowsRead: number; rowsWritten: number }>>;
}

export const MAX_KEY = 200;
export const MAX_VALUE = 500_000; // bytes of text; a D1 row may hold 2 MB, this leaves room
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;

export function checkKey(key: string): string | null {
  if (!key || key.length > MAX_KEY) return 'The key must be 1-' + MAX_KEY + ' characters.';
  if (!KEY_RE.test(key) || key.includes('..')) return 'The key may only use letters, digits and . _ : / - (no "..").';
  return null;
}
function checkValue(v: string): string | null {
  return Buffer.byteLength(v, 'utf8') > MAX_VALUE ? 'The value is too large (limit ' + MAX_VALUE + ' bytes).' : null;
}

// ---- in-memory store: tests, and the safe stand-in when nothing is configured --------------------------------

export class MemoryStore implements DurableStore {
  readonly kind = 'memory';
  private m = new Map<string, DurableItem>();
  constructor(private now: () => number = Date.now) {}
  async get(key: string): Promise<Res<DurableItem | null>> {
    const bad = checkKey(key);
    return bad ? { ok: false, error: bad } : { ok: true, value: this.m.get(key) ?? null };
  }
  async put(key: string, value: string): Promise<Res<{ updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const updatedAt = this.now();
    this.m.set(key, { key, value, updatedAt });
    return { ok: true, value: { updatedAt } };
  }
  async delete(key: string): Promise<Res<boolean>> {
    const bad = checkKey(key);
    return bad ? { ok: false, error: bad } : { ok: true, value: this.m.delete(key) };
  }
  async putNew(key: string, value: string): Promise<Res<{ created: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const old = this.m.get(key);
    if (old) return { ok: true, value: { created: false, updatedAt: old.updatedAt } };
    const updatedAt = this.now();
    this.m.set(key, { key, value, updatedAt });
    return { ok: true, value: { created: true, updatedAt } };
  }
  async cas(key: string, value: string, expected: number): Promise<Res<{ swapped: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const old = this.m.get(key);
    if (!old || old.updatedAt !== expected) return { ok: true, value: { swapped: false, updatedAt: old ? old.updatedAt : 0 } };
    const updatedAt = Math.max(this.now(), expected + 1);
    this.m.set(key, { key, value, updatedAt });
    return { ok: true, value: { swapped: true, updatedAt } };
  }
  async list(prefix: string, limit = 100): Promise<Res<{ key: string; updatedAt: number }[]>> {
    const rows = [...this.m.values()].filter((i) => i.key.startsWith(prefix)).sort((a, b) => a.key.localeCompare(b.key)).slice(0, Math.min(Math.max(limit, 1), 500));
    return { ok: true, value: rows.map((i) => ({ key: i.key, updatedAt: i.updatedAt })) };
  }
  async health() {
    return { ok: true as const, value: { rowsRead: 0, rowsWritten: 0 } };
  }
}

// ---- Cloudflare D1 over the web API --------------------------------------------------------------------------

export interface D1Config {
  accountId: string;
  databaseId: string;
  token: string;
}
export function d1Config(env: Record<string, string | undefined> = process.env): D1Config | null {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const databaseId = env.CLOUDFLARE_D1_DATABASE_ID?.trim();
  const token = env.CLOUDFLARE_D1_TOKEN?.trim();
  if (!accountId || !databaseId || !token) return null;
  if (!/^[0-9a-f]{32}$/i.test(accountId) || !/^[0-9a-f-]{36}$/i.test(databaseId)) return null;
  return { accountId, databaseId, token };
}

type Fetcher = (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;
const SCHEMA = 'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at INTEGER NOT NULL)';

interface D1Answer {
  success?: boolean;
  errors?: { message?: string }[];
  result?: { results?: Record<string, unknown>[]; meta?: { rows_read?: number; rows_written?: number } }[];
}

export class D1Store implements DurableStore {
  readonly kind = 'cloudflare-d1';
  private ready = false;
  constructor(private cfg: D1Config, private fetcher: Fetcher = safeFetch, private now: () => number = Date.now) {}

  private async query(sql: string, params: (string | number)[] = []): Promise<Res<{ rows: Record<string, unknown>[]; read: number; written: number }>> {
    try {
      const res = await this.fetcher('https://api.cloudflare.com/client/v4/accounts/' + this.cfg.accountId + '/d1/database/' + this.cfg.databaseId + '/query', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + this.cfg.token },
        body: JSON.stringify({ sql, params }),
        maxBytes: 1_500_000,
        timeoutMs: 15_000,
        contentTypes: ['application/json'],
      });
      let body: D1Answer;
      try {
        body = JSON.parse(res.text) as D1Answer;
      } catch {
        return { ok: false, error: 'D1 answered with something unreadable (status ' + res.status + ').' };
      }
      if (!res.ok || body.success === false) {
        const msg = (body.errors && body.errors[0] && body.errors[0].message) || 'status ' + res.status;
        return { ok: false, error: 'D1 said: ' + String(msg).replace(this.cfg.token, '***').slice(0, 200) };
      }
      const first = body.result && body.result[0];
      return { ok: true, value: { rows: (first && first.results) || [], read: first?.meta?.rows_read ?? 0, written: first?.meta?.rows_written ?? 0 } };
    } catch (e) {
      return { ok: false, error: 'Could not reach D1: ' + (e instanceof Error ? e.message : String(e)).replace(this.cfg.token, '***').slice(0, 200) };
    }
  }

  private async init(): Promise<Res<true>> {
    if (this.ready) return { ok: true, value: true };
    const r = await this.query(SCHEMA);
    if (!r.ok) return r;
    this.ready = true;
    return { ok: true, value: true };
  }

  async get(key: string): Promise<Res<DurableItem | null>> {
    const bad = checkKey(key);
    if (bad) return { ok: false, error: bad };
    const i = await this.init();
    if (!i.ok) return i;
    const r = await this.query('SELECT k, v, updated_at FROM kv WHERE k = ?', [key]);
    if (!r.ok) return r;
    const row = r.value.rows[0];
    return { ok: true, value: row ? { key: String(row.k), value: String(row.v), updatedAt: Number(row.updated_at) } : null };
  }
  async put(key: string, value: string): Promise<Res<{ updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const i = await this.init();
    if (!i.ok) return i;
    const updatedAt = this.now();
    const r = await this.query('INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at', [key, value, updatedAt]);
    return r.ok ? { ok: true, value: { updatedAt } } : r;
  }
  async delete(key: string): Promise<Res<boolean>> {
    const bad = checkKey(key);
    if (bad) return { ok: false, error: bad };
    const i = await this.init();
    if (!i.ok) return i;
    const r = await this.query('DELETE FROM kv WHERE k = ?', [key]);
    return r.ok ? { ok: true, value: r.value.written > 0 } : r;
  }
  async putNew(key: string, value: string): Promise<Res<{ created: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const i = await this.init();
    if (!i.ok) return i;
    const updatedAt = this.now();
    const r = await this.query('INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING', [key, value, updatedAt]);
    return r.ok ? { ok: true, value: { created: r.value.written > 0, updatedAt } } : r;
  }
  async cas(key: string, value: string, expected: number): Promise<Res<{ swapped: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const i = await this.init();
    if (!i.ok) return i;
    const updatedAt = Math.max(this.now(), expected + 1);
    const r = await this.query('UPDATE kv SET v = ?, updated_at = ? WHERE k = ? AND updated_at = ?', [value, updatedAt, key, expected]);
    return r.ok ? { ok: true, value: { swapped: r.value.written > 0, updatedAt } } : r;
  }
  async list(prefix: string, limit = 100): Promise<Res<{ key: string; updatedAt: number }[]>> {
    if (prefix && checkKey(prefix + 'x')) return { ok: false, error: 'Bad prefix.' };
    const i = await this.init();
    if (!i.ok) return i;
    const n = Math.min(Math.max(Math.floor(limit), 1), 500);
    // Escape LIKE wildcards so a prefix is matched literally.
    const like = prefix.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    const r = await this.query("SELECT k, updated_at FROM kv WHERE k LIKE ? ESCAPE '\\' ORDER BY k LIMIT ?", [like, n]);
    return r.ok ? { ok: true, value: r.value.rows.map((x) => ({ key: String(x.k), updatedAt: Number(x.updated_at) })) } : r;
  }
  async health() {
    const i = await this.init();
    if (!i.ok) return i;
    const r = await this.query('SELECT 1 AS ok');
    return r.ok ? { ok: true as const, value: { rowsRead: r.value.read, rowsWritten: r.value.written } } : r;
  }
}

// ---- the EDITH durable Worker (workers/durable-kv) ------------------------------------------------------------
// Preferred over the raw D1 web API: the Worker only knows five operations and holds the database binding, so EDITH needs no
// Cloudflare API token and a leaked secret cannot run free-form SQL.

export interface WorkerConfig {
  url: string;
  token: string;
}
export function workerConfig(env: Record<string, string | undefined> = process.env): WorkerConfig | null {
  const url = env.EDITH_KV_URL?.trim().replace(/\/+$/, '');
  const token = env.EDITH_KV_TOKEN?.trim();
  if (!url || !token || token.length < 32 || !/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(url)) return null;
  return { url, token };
}

export class WorkerStore implements DurableStore {
  readonly kind = 'edith-kv-worker';
  constructor(private cfg: WorkerConfig, private fetcher: Fetcher = safeFetch) {}

  private async call(body: Record<string, unknown>): Promise<Res<Record<string, unknown>>> {
    try {
      const res = await this.fetcher(this.cfg.url + '/kv', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + this.cfg.token },
        body: JSON.stringify(body),
        maxBytes: 1_500_000,
        timeoutMs: 15_000,
        contentTypes: ['application/json'],
      });
      let out: Record<string, unknown>;
      try {
        out = JSON.parse(res.text) as Record<string, unknown>;
      } catch {
        return { ok: false, error: 'The storage worker answered with something unreadable (status ' + res.status + ').' };
      }
      if (!res.ok || out.ok !== true) return { ok: false, error: 'The storage worker said: ' + String(out.error ?? 'status ' + res.status).replace(this.cfg.token, '***').slice(0, 200) };
      return { ok: true, value: out };
    } catch (e) {
      return { ok: false, error: 'Could not reach the storage worker: ' + (e instanceof Error ? e.message : String(e)).replace(this.cfg.token, '***').slice(0, 200) };
    }
  }

  async get(key: string): Promise<Res<DurableItem | null>> {
    const bad = checkKey(key);
    if (bad) return { ok: false, error: bad };
    const r = await this.call({ op: 'get', key });
    if (!r.ok) return r;
    const it = r.value.item as { key?: unknown; value?: unknown; updatedAt?: unknown } | null | undefined;
    return { ok: true, value: it ? { key: String(it.key), value: String(it.value), updatedAt: Number(it.updatedAt) } : null };
  }
  async put(key: string, value: string): Promise<Res<{ updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const r = await this.call({ op: 'put', key, value });
    return r.ok ? { ok: true, value: { updatedAt: Number(r.value.updatedAt) } } : r;
  }
  async delete(key: string): Promise<Res<boolean>> {
    const bad = checkKey(key);
    if (bad) return { ok: false, error: bad };
    const r = await this.call({ op: 'delete', key });
    return r.ok ? { ok: true, value: r.value.deleted === true } : r;
  }
  async putNew(key: string, value: string): Promise<Res<{ created: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const r = await this.call({ op: 'putNew', key, value });
    return r.ok ? { ok: true, value: { created: r.value.created === true, updatedAt: Number(r.value.updatedAt) } } : r;
  }
  async cas(key: string, value: string, expected: number): Promise<Res<{ swapped: boolean; updatedAt: number }>> {
    const bad = checkKey(key) ?? checkValue(value);
    if (bad) return { ok: false, error: bad };
    const r = await this.call({ op: 'cas', key, value, expected });
    return r.ok ? { ok: true, value: { swapped: r.value.swapped === true, updatedAt: Number(r.value.updatedAt) } } : r;
  }
  async list(prefix: string, limit = 100): Promise<Res<{ key: string; updatedAt: number }[]>> {
    if (prefix && checkKey(prefix + 'x')) return { ok: false, error: 'Bad prefix.' };
    const r = await this.call({ op: 'list', prefix, limit });
    if (!r.ok) return r;
    const items = Array.isArray(r.value.items) ? (r.value.items as { key?: unknown; updatedAt?: unknown }[]) : [];
    return { ok: true, value: items.map((x) => ({ key: String(x.key), updatedAt: Number(x.updatedAt) })) };
  }
  async health() {
    const r = await this.call({ op: 'health' });
    return r.ok ? { ok: true as const, value: { rowsRead: Number(r.value.rowsRead) || 0, rowsWritten: Number(r.value.rowsWritten) || 0 } } : r;
  }
}

/** The configured durable store (the Worker first, then the raw D1 web API), or null when none is set up (callers then stay on device storage and say so). */
export function getDurableStore(env: Record<string, string | undefined> = process.env, fetcher?: Fetcher): DurableStore | null {
  const w = workerConfig(env);
  if (w) return new WorkerStore(w, fetcher);
  const cfg = d1Config(env);
  return cfg ? new D1Store(cfg, fetcher) : null;
}
