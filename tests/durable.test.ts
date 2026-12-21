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
