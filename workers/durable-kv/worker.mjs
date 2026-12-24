// EDITH durable key-value Worker (T09). A tiny, narrow door in front of one Cloudflare D1 database.
// It only knows seven operations (get, put, putNew, cas, delete, list, health). It cannot run free-form SQL, so a leaked secret can
// read and write EDITH's own keys but cannot drop tables or touch anything else.
// Binding: DB (the D1 database). Secret: EDITH_KV_TOKEN (the bearer token EDITH sends). Free plan limits checked 2026-12-21:
// 500 MB per database, 5 million rows read and 100,000 rows written per day, 100,000 Worker requests per day.

const MAX_KEY = 200;
const MAX_VALUE = 500000;
const MAX_BODY = 600000;
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;
const SCHEMA = 'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at INTEGER NOT NULL)';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, error) => json(status, { ok: false, error });

function keyProblem(key) {
  if (typeof key !== 'string' || key.length < 1 || key.length > MAX_KEY) return 'The key must be 1-' + MAX_KEY + ' characters.';
  if (!KEY_RE.test(key) || key.includes('..')) return 'The key may only use letters, digits and . _ : / - (no "..").';
  return null;
}

async function sameSecret(given, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(expected))]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

let schemaReady = false;

export async function handle(request, env, now = Date.now) {
  const url = new URL(request.url);
  if (url.pathname !== '/kv') return fail(404, 'Not found.');
  if (request.method !== 'POST') return fail(405, 'Use POST.');
  if (!env.EDITH_KV_TOKEN || String(env.EDITH_KV_TOKEN).length < 32) return fail(503, 'The worker has no secret set.');
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ') || !(await sameSecret(auth.slice(7), String(env.EDITH_KV_TOKEN)))) return fail(401, 'Not allowed.');
  if (!env.DB) return fail(503, 'The worker has no database bound.');

  const text = await request.text();
  if (text.length > MAX_BODY) return fail(413, 'The request is too large.');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, 'The body must be JSON.');
  }
  if (!body || typeof body !== 'object') return fail(400, 'The body must be a JSON object.');

  try {
    if (!schemaReady) {
      await env.DB.prepare(SCHEMA).run();
      schemaReady = true;
    }
    switch (body.op) {
      case 'get': {
        const bad = keyProblem(body.key);
        if (bad) return fail(400, bad);
        const r = await env.DB.prepare('SELECT k, v, updated_at FROM kv WHERE k = ?').bind(body.key).all();
        const row = r.results && r.results[0];
        return json(200, { ok: true, item: row ? { key: String(row.k), value: String(row.v), updatedAt: Number(row.updated_at) } : null });
      }
      case 'put': {
        const bad = keyProblem(body.key);
        if (bad) return fail(400, bad);
        if (typeof body.value !== 'string') return fail(400, 'The value must be text.');
        if (new TextEncoder().encode(body.value).length > MAX_VALUE) return fail(413, 'The value is too large (limit ' + MAX_VALUE + ' bytes).');
        const updatedAt = now();
        await env.DB.prepare('INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at').bind(body.key, body.value, updatedAt).run();
        return json(200, { ok: true, updatedAt });
      }
      case 'putNew': {
        const bad = keyProblem(body.key);
        if (bad) return fail(400, bad);
        if (typeof body.value !== 'string') return fail(400, 'The value must be text.');
        if (new TextEncoder().encode(body.value).length > MAX_VALUE) return fail(413, 'The value is too large (limit ' + MAX_VALUE + ' bytes).');
        const updatedAt = now();
        const r = await env.DB.prepare('INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING').bind(body.key, body.value, updatedAt).run();
        return json(200, { ok: true, created: ((r.meta && r.meta.changes) || 0) > 0, updatedAt });
      }
      case 'cas': {
        const bad = keyProblem(body.key);
        if (bad) return fail(400, bad);
        if (typeof body.value !== 'string') return fail(400, 'The value must be text.');
        if (!Number.isFinite(body.expected)) return fail(400, 'expected must be a number.');
        if (new TextEncoder().encode(body.value).length > MAX_VALUE) return fail(413, 'The value is too large (limit ' + MAX_VALUE + ' bytes).');
        const updatedAt = Math.max(now(), body.expected + 1);
        const r = await env.DB.prepare('UPDATE kv SET v = ?, updated_at = ? WHERE k = ? AND updated_at = ?').bind(body.value, updatedAt, body.key, body.expected).run();
        return json(200, { ok: true, swapped: ((r.meta && r.meta.changes) || 0) > 0, updatedAt });
      }
      case 'delete': {
        const bad = keyProblem(body.key);
        if (bad) return fail(400, bad);
        const r = await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(body.key).run();
        return json(200, { ok: true, deleted: ((r.meta && r.meta.changes) || 0) > 0 });
      }
      case 'list': {
        const prefix = typeof body.prefix === 'string' ? body.prefix : '';
        if (prefix && keyProblem(prefix + 'x')) return fail(400, 'Bad prefix.');
        const n = Math.min(Math.max(Math.floor(Number(body.limit) || 100), 1), 500);
        const like = prefix.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
        const r = await env.DB.prepare("SELECT k, updated_at FROM kv WHERE k LIKE ? ESCAPE '\\' ORDER BY k LIMIT ?").bind(like, n).all();
        return json(200, { ok: true, items: (r.results || []).map((x) => ({ key: String(x.k), updatedAt: Number(x.updated_at) })) });
      }
      case 'health': {
        const r = await env.DB.prepare('SELECT 1 AS ok').all();
        const m = r.meta || {};
        return json(200, { ok: true, rowsRead: m.rows_read || 0, rowsWritten: m.rows_written || 0 });
      }
      default:
        return fail(400, 'Unknown operation.');
    }
  } catch (e) {
    return fail(500, 'The database failed: ' + String(e && e.message ? e.message : e).slice(0, 200));
  }
}

export default {
  fetch(request, env) {
    return handle(request, env);
  },
};
