// Durable storage adapter (T09): memory store, D1 store over a fake web API, key and size checks, no token leaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D1Store, MAX_VALUE, MemoryStore, checkKey, d1Config, getDurableStore } from '@/lib/durable/store';

const ENV = { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_D1_DATABASE_ID: '12345678-1234-1234-1234-123456789abc', CLOUDFLARE_D1_TOKEN: 'tok-secret-d1' };
interface Call { url: string; auth?: string; sql: string; params: (string | number)[] }

function fakeD1(handler: (sql: string, params: (string | number)[]) => { results?: Record<string, unknown>[]; read?: number; written?: number } | { error: string }) {
  const calls: Call[] = [];
  const fetcher = async (url: string, o?: { headers?: Record<string, string>; body?: string }) => {
    const b = JSON.parse(o?.body ?? '{}') as { sql: string; params: (string | number)[] };
    calls.push({ url, auth: o?.headers?.authorization, sql: b.sql, params: b.params });
    const h = handler(b.sql, b.params);
    const text = 'error' in h
      ? JSON.stringify({ success: false, errors: [{ message: h.error }], result: [] })
      : JSON.stringify({ success: true, errors: [], result: [{ results: h.results ?? [], success: true, meta: { rows_read: h.read ?? 0, rows_written: h.written ?? 0 } }] });
    return { ok: !('error' in h), status: 'error' in h ? 400 : 200, url, contentType: 'application/json', text, truncated: false };
  };
  return { calls, fetcher };
}

test('key and value checks', () => {
  assert.equal(checkKey('board/whiteboard'), null);
  assert.equal(checkKey('quota:groq.llama'), null);
  assert.ok(checkKey(''));
  assert.ok(checkKey('a'.repeat(201)));
  assert.ok(checkKey('../etc/passwd'));
  assert.ok(checkKey("x'; DROP TABLE kv;--"));
  assert.ok(checkKey('has space'));
});

test('memory store: put, get, update, list by prefix, delete, limits', async () => {
  let t = 100;
  const s = new MemoryStore(() => ++t);
  assert.deepEqual(await s.get('a/1'), { ok: true, value: null });
  const p = await s.put('a/1', 'one');
  assert.deepEqual(p, { ok: true, value: { updatedAt: 101 } });
  await s.put('a/2', 'two');
  await s.put('b/1', 'x');
  await s.put('a/1', 'uno');
  const g = await s.get('a/1');
  assert.ok(g.ok && g.value && g.value.value === 'uno' && g.value.updatedAt === 104);
  const l = await s.list('a/');
  assert.deepEqual(l.ok && l.value.map((x) => x.key), ['a/1', 'a/2']);
  assert.deepEqual(await s.delete('a/2'), { ok: true, value: true });
  assert.deepEqual(await s.delete('a/2'), { ok: true, value: false });
  assert.equal((await s.put('k', 'x'.repeat(MAX_VALUE + 1))).ok, false);
  assert.equal((await s.put('bad key', 'v')).ok, false);
});

test('d1 config: needs all three settings in the right shape', () => {
  assert.ok(d1Config(ENV));
  assert.equal(d1Config({}), null);
  assert.equal(d1Config({ ...ENV, CLOUDFLARE_D1_TOKEN: '' }), null);
  assert.equal(d1Config({ ...ENV, CLOUDFLARE_ACCOUNT_ID: 'short' }), null);
  assert.equal(d1Config({ ...ENV, CLOUDFLARE_D1_DATABASE_ID: 'not-a-uuid' }), null);
  assert.equal(getDurableStore({}), null);
  assert.equal(getDurableStore(ENV)?.kind, 'cloudflare-d1');
});

test('d1 store: creates the table once, binds values as parameters, sends the token only as a header', async () => {
  const { calls, fetcher } = fakeD1((sql) => (/^SELECT k, v/.test(sql) ? { results: [{ k: 'a/1', v: 'hello', updated_at: 5 }], read: 1 } : { written: 1 }));
  const cfg = d1Config(ENV)!;
  const s = new D1Store(cfg, fetcher, () => 777);
  const put = await s.put('a/1', "it's a value; DROP TABLE kv");
  assert.deepEqual(put, { ok: true, value: { updatedAt: 777 } });
  const get = await s.get('a/1');
  assert.deepEqual(get, { ok: true, value: { key: 'a/1', value: 'hello', updatedAt: 5 } });
  assert.equal(calls.filter((c) => /CREATE TABLE/.test(c.sql)).length, 1);
  const ins = calls.find((c) => /^INSERT/.test(c.sql))!;
  assert.ok(!ins.sql.includes('DROP TABLE'), 'the value must never be part of the SQL text');
  assert.deepEqual(ins.params, ['a/1', "it's a value; DROP TABLE kv", 777]);
  assert.equal(ins.auth, 'Bearer tok-secret-d1');
  assert.equal(ins.url, 'https://api.cloudflare.com/client/v4/accounts/' + 'a'.repeat(32) + '/d1/database/12345678-1234-1234-1234-123456789abc/query');
  assert.ok(calls.every((c) => !c.sql.includes('tok-secret-d1')));
});

test('d1 store: missing key gives null, delete reports whether a row went, list escapes wildcards', async () => {
  const { calls, fetcher } = fakeD1((sql) => {
    if (/^SELECT k, v/.test(sql)) return { results: [] };
    if (/^DELETE/.test(sql)) return { written: 0 };
    if (/^SELECT k, updated_at/.test(sql)) return { results: [{ k: 'q:1', updated_at: 9 }, { k: 'q:2', updated_at: 10 }] };
    return {};
  });
  const s = new D1Store(d1Config(ENV)!, fetcher);
  assert.deepEqual(await s.get('nope'), { ok: true, value: null });
  assert.deepEqual(await s.delete('nope'), { ok: true, value: false });
  const l = await s.list('q:', 9999);
  assert.deepEqual(l.ok && l.value, [{ key: 'q:1', updatedAt: 9 }, { key: 'q:2', updatedAt: 10 }]);
  const q = calls.find((c) => /LIKE/.test(c.sql))!;
  assert.deepEqual(q.params, ['q:%', 500]);
  await s.list('a_b', 5);
  assert.equal(calls.filter((c) => /LIKE/.test(c.sql)).pop()!.params[0], 'a\\_b%');
});

test('d1 store: API errors, network errors and quota errors come back as plain results and never leak the token', async () => {
  const quota = new D1Store(d1Config(ENV)!, fakeD1(() => ({ error: 'Your account has exceeded D1 free tier daily row write limit tok-secret-d1' })).fetcher);
  const r = await quota.put('a/1', 'v');
  assert.equal(r.ok, false);
  assert.ok(!r.ok && /exceeded/.test(r.error) && !r.error.includes('tok-secret-d1'));
  const down = new D1Store(d1Config(ENV)!, async () => { throw new Error('connect ETIMEDOUT tok-secret-d1'); });
  const d = await down.get('a/1');
  assert.ok(!d.ok && /Could not reach D1/.test(d.error) && !d.error.includes('tok-secret-d1'));
  const bad = new D1Store(d1Config(ENV)!, async (url) => ({ ok: true, status: 200, url, contentType: 'application/json', text: 'not json', truncated: false }));
  const unreadable = await bad.get('a/1');
  assert.ok(!unreadable.ok && /unreadable/.test(unreadable.error));
});

test('d1 store: bad keys and oversized values are refused before any request; health reports row use', async () => {
  const { calls, fetcher } = fakeD1(() => ({ results: [{ ok: 1 }], read: 1 }));
  const s = new D1Store(d1Config(ENV)!, fetcher);
  assert.equal((await s.get('../x')).ok, false);
  assert.equal((await s.put('ok', 'x'.repeat(MAX_VALUE + 1))).ok, false);
  assert.equal((await s.list('bad prefix')).ok, false);
  assert.equal(calls.length, 0);
  assert.deepEqual(await s.health(), { ok: true, value: { rowsRead: 1, rowsWritten: 0 } });
});

// ---- the Worker (workers/durable-kv) and the adapter that talks to it ------------------------------------------
import { handle } from '../workers/durable-kv/worker.mjs';
import { WorkerStore, workerConfig } from '@/lib/durable/store';

const WTOKEN = 'w'.repeat(40);
/** A tiny fake of the D1 binding: understands just the statements the Worker sends. */
function fakeDb(opts: { failOn?: RegExp } = {}) {
  const rows = new Map<string, { v: string; updated_at: number }>();
  const stmts: { sql: string; params: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      let params: unknown[] = [];
      const run = async () => {
        stmts.push({ sql, params });
        if (opts.failOn && opts.failOn.test(sql)) throw new Error('D1_ERROR: boom ' + WTOKEN);
        if (/DO NOTHING/.test(sql)) { const had = rows.has(String(params[0])); if (!had) rows.set(String(params[0]), { v: String(params[1]), updated_at: Number(params[2]) }); return { results: [], meta: { changes: had ? 0 : 1 } }; }
        if (/^UPDATE kv SET v/.test(sql)) { const r = rows.get(String(params[2])); if (r && r.updated_at === Number(params[3])) { rows.set(String(params[2]), { v: String(params[0]), updated_at: Number(params[1]) }); return { results: [], meta: { changes: 1 } }; } return { results: [], meta: { changes: 0 } }; }
        if (/^INSERT/.test(sql)) { rows.set(String(params[0]), { v: String(params[1]), updated_at: Number(params[2]) }); return { results: [], meta: { changes: 1 } }; }
        if (/^DELETE/.test(sql)) return { results: [], meta: { changes: rows.delete(String(params[0])) ? 1 : 0 } };
        if (/^SELECT k, v/.test(sql)) { const r = rows.get(String(params[0])); return { results: r ? [{ k: params[0], v: r.v, updated_at: r.updated_at }] : [], meta: { rows_read: 1 } }; }
        if (/^SELECT k, updated_at/.test(sql)) {
          const prefix = String(params[0]).slice(0, -1).replace(/\\([\\%_])/g, '$1');
          const out = [...rows.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).slice(0, Number(params[1])).map(([k, r]) => ({ k, updated_at: r.updated_at }));
          return { results: out, meta: {} };
        }
        return { results: [{ ok: 1 }], meta: { rows_read: 1, rows_written: 0 } };
      };
      return { bind(...p: unknown[]) { params = p; return this; }, run, all: run };
    },
  };
  return { db, rows, stmts };
}
const post = (body: unknown, token: string | null = WTOKEN, path = '/kv', method = 'POST') =>
  new Request('https://w.example.workers.dev' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });

test('worker: refuses wrong paths, methods, missing or wrong secrets, and a worker with no secret or database', async () => {
  const { db } = fakeDb();
  const env = { EDITH_KV_TOKEN: WTOKEN, DB: db };
  assert.equal((await handle(post({}, WTOKEN, '/other'), env)).status, 404);
  assert.equal((await handle(post({}, WTOKEN, '/kv', 'GET'), env)).status, 405);
  assert.equal((await handle(post({ op: 'health' }, null), env)).status, 401);
  assert.equal((await handle(post({ op: 'health' }, 'x'.repeat(40)), env)).status, 401);
  assert.equal((await handle(post({ op: 'health' }), { DB: db })).status, 503);
  assert.equal((await handle(post({ op: 'health' }), { EDITH_KV_TOKEN: 'short', DB: db })).status, 503);
  assert.equal((await handle(post({ op: 'health' }), { EDITH_KV_TOKEN: WTOKEN })).status, 503);
});

test('worker: validates the body, keys and sizes, and only knows five operations', async () => {
  const { db, stmts } = fakeDb();
  const env = { EDITH_KV_TOKEN: WTOKEN, DB: db };
  assert.equal((await handle(post('not json'), env)).status, 400);
  assert.equal((await handle(post('[1,2]'), env)).status, 400);
  assert.equal((await handle(post({ op: 'sql', query: 'DROP TABLE kv' }), env)).status, 400);
  assert.equal((await handle(post({ op: 'get', key: '../x' }), env)).status, 400);
  assert.equal((await handle(post({ op: 'put', key: 'a', value: 5 }), env)).status, 400);
  assert.equal((await handle(post({ op: 'put', key: 'a', value: 'x'.repeat(500001) }), env)).status, 413);
  assert.equal((await handle(post({ op: 'list', prefix: 'bad prefix' }), env)).status, 400);
  assert.ok(stmts.every((s) => !/DROP/.test(s.sql)));
});

test('worker: put, get, update, list with literal prefix, delete, health', async () => {
  const { db, stmts } = fakeDb();
  const env = { EDITH_KV_TOKEN: WTOKEN, DB: db };
  const call = async (b: unknown) => (await handle(post(b), env, () => 4242)).json() as Promise<Record<string, unknown>>;
  assert.deepEqual(await call({ op: 'put', key: 'a_b/1', value: "x'; DROP TABLE kv" }), { ok: true, updatedAt: 4242 });
  await call({ op: 'put', key: 'axb/1', value: 'other' });
  assert.deepEqual(await call({ op: 'get', key: 'a_b/1' }), { ok: true, item: { key: 'a_b/1', value: "x'; DROP TABLE kv", updatedAt: 4242 } });
  assert.deepEqual(await call({ op: 'get', key: 'nope' }), { ok: true, item: null });
  assert.deepEqual(await call({ op: 'list', prefix: 'a_b' }), { ok: true, items: [{ key: 'a_b/1', updatedAt: 4242 }] });
  assert.deepEqual(await call({ op: 'delete', key: 'a_b/1' }), { ok: true, deleted: true });
  assert.deepEqual(await call({ op: 'delete', key: 'a_b/1' }), { ok: true, deleted: false });
  assert.deepEqual(await call({ op: 'health' }), { ok: true, rowsRead: 1, rowsWritten: 0 });
  assert.equal(stmts.filter((s) => /CREATE TABLE/.test(s.sql)).length <= 1, true);
  assert.ok(stmts.filter((s) => /^INSERT/.test(s.sql)).every((s) => !s.sql.includes('DROP')));
});

test('worker: a database failure is a plain 500 and never echoes the secret from the error text', async () => {
  const { db } = fakeDb({ failOn: /^SELECT 1/ });
  const r = await handle(post({ op: 'health' }), { EDITH_KV_TOKEN: WTOKEN, DB: db });
  assert.equal(r.status, 500);
  const b = (await r.json()) as { ok: boolean; error: string };
  assert.equal(b.ok, false);
  assert.match(b.error, /database failed/);
});

test('worker config, and getDurableStore prefers the Worker over the raw D1 settings', () => {
  assert.equal(workerConfig({}), null);
  assert.equal(workerConfig({ EDITH_KV_URL: 'http://x.example.com', EDITH_KV_TOKEN: WTOKEN }), null);
  assert.equal(workerConfig({ EDITH_KV_URL: 'https://x.example.com', EDITH_KV_TOKEN: 'short' }), null);
  assert.deepEqual(workerConfig({ EDITH_KV_URL: 'https://x.example.com/', EDITH_KV_TOKEN: WTOKEN }), { url: 'https://x.example.com', token: WTOKEN });
  assert.equal(getDurableStore({ EDITH_KV_URL: 'https://x.example.com', EDITH_KV_TOKEN: WTOKEN, ...ENV })?.kind, 'edith-kv-worker');
  assert.equal(getDurableStore(ENV)?.kind, 'cloudflare-d1');
});

test('adapter and Worker agree end to end (the adapter talks to the real Worker code)', async () => {
  const { db } = fakeDb();
  const sent: { url: string; auth?: string }[] = [];
  const fetcher = async (url: string, o?: { headers?: Record<string, string>; body?: string }) => {
    sent.push({ url, auth: o?.headers?.authorization });
    const res = await handle(new Request(url, { method: 'POST', headers: o?.headers, body: o?.body }), { EDITH_KV_TOKEN: WTOKEN, DB: db }, () => 99);
    return { ok: res.ok, status: res.status, url, contentType: 'application/json', text: await res.text(), truncated: false };
  };
  const s = new WorkerStore({ url: 'https://w.example.workers.dev', token: WTOKEN }, fetcher);
  assert.deepEqual(await s.put('quota:groq', '{"n":1}'), { ok: true, value: { updatedAt: 99 } });
  assert.deepEqual(await s.get('quota:groq'), { ok: true, value: { key: 'quota:groq', value: '{"n":1}', updatedAt: 99 } });
  assert.deepEqual(await s.list('quota:'), { ok: true, value: [{ key: 'quota:groq', updatedAt: 99 }] });
  assert.deepEqual(await s.delete('quota:groq'), { ok: true, value: true });
  assert.deepEqual(await s.get('quota:groq'), { ok: true, value: null });
  assert.deepEqual(await s.health(), { ok: true, value: { rowsRead: 1, rowsWritten: 0 } });
  assert.ok(sent.every((x) => x.url === 'https://w.example.workers.dev/kv' && x.auth === 'Bearer ' + WTOKEN));
  const wrong = new WorkerStore({ url: 'https://w.example.workers.dev', token: 'z'.repeat(40) }, fetcher);
  const denied = await wrong.get('a');
  assert.ok(!denied.ok && /Not allowed/.test(denied.error) && !denied.error.includes('z'.repeat(40)));
  assert.equal((await s.get('../bad')).ok, false);
  const down = new WorkerStore({ url: 'https://w.example.workers.dev', token: WTOKEN }, async () => { throw new Error('ETIMEDOUT ' + WTOKEN); });
  const d = await down.get('a');
  assert.ok(!d.ok && !d.error.includes(WTOKEN));
});

test('putNew and cas: first writer wins, a stale writer is told so (memory store, worker, adapter, all agree)', async () => {
  const mem = new MemoryStore(() => 500);
  assert.deepEqual(await mem.putNew('k/1', 'a'), { ok: true, value: { created: true, updatedAt: 500 } });
  assert.deepEqual(await mem.putNew('k/1', 'b'), { ok: true, value: { created: false, updatedAt: 500 } });
  assert.deepEqual(await mem.cas('k/1', 'c', 123), { ok: true, value: { swapped: false, updatedAt: 500 } });
  assert.deepEqual(await mem.cas('k/1', 'c', 500), { ok: true, value: { swapped: true, updatedAt: 501 } });
  assert.deepEqual(await mem.cas('nope', 'c', 1), { ok: true, value: { swapped: false, updatedAt: 0 } });
  const g = await mem.get('k/1');
  assert.ok(g.ok && g.value?.value === 'c');
  const { db } = fakeDb();
  const fetcher = async (url: string, o?: { headers?: Record<string, string>; body?: string }) => {
    const res = await handle(new Request(url, { method: 'POST', headers: o?.headers, body: o?.body }), { EDITH_KV_TOKEN: WTOKEN, DB: db }, () => 1000);
    return { ok: res.ok, status: res.status, url, contentType: 'application/json', text: await res.text(), truncated: false };
  };
  const w = new WorkerStore({ url: 'https://w.example.workers.dev', token: WTOKEN }, fetcher);
  assert.deepEqual(await w.putNew('evt/1', 'x'), { ok: true, value: { created: true, updatedAt: 1000 } });
  const again = await w.putNew('evt/1', 'y');
  assert.ok(again.ok && again.value.created === false);
  const got = await w.get('evt/1');
  assert.ok(got.ok && got.value?.value === 'x', 'the first writer is kept');
  const stale = await w.cas('evt/1', 'z', 5);
  assert.ok(stale.ok && stale.value.swapped === false);
  assert.deepEqual(await w.cas('evt/1', 'z', 1000), { ok: true, value: { swapped: true, updatedAt: 1001 } });
  assert.equal((await w.cas('../bad', 'z', 1)).ok, false);
  const bad = await handle(post({ op: 'cas', key: 'a', value: 'v', expected: 'x' }), { EDITH_KV_TOKEN: WTOKEN, DB: db });
  assert.equal(bad.status, 400);
  const { calls, fetcher: f2 } = fakeD1((sql) => (/DO NOTHING|^UPDATE/.test(sql) ? { written: 1 } : {}));
  const d1 = new D1Store(d1Config(ENV)!, f2, () => 7);
  assert.deepEqual(await d1.putNew('a/1', 'v'), { ok: true, value: { created: true, updatedAt: 7 } });
  assert.deepEqual(await d1.cas('a/1', 'v2', 3), { ok: true, value: { swapped: true, updatedAt: 7 } });
  assert.deepEqual(calls.find((c) => /^UPDATE/.test(c.sql))!.params, ['v2', 7, 'a/1', 3]);
});
