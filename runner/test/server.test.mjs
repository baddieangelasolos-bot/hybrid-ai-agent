import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Outbox } from '../src/callbacks.mjs';
import { checkOwnerOnly, getDeviceId, loadEnvFile, secretProblem } from '../src/secrets.mjs';
import { createServer } from '../src/server.mjs';
import { signBody, verifyBody } from '../src/util.mjs';
import { DEVICE, SECRET, approve, setup, until } from './helpers.mjs';

async function boot(opts = {}) {
  const s = setup(opts);
  const server = createServer({ manager: s.manager, secret: SECRET, deviceId: DEVICE, rate: opts.rate });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) };
  };
  return { ...s, server, base, call, close: async () => { await s.manager.shutdown(); await new Promise((r) => server.close(r)); s.cleanup(); } };
}

test('server: only loopback, public health, everything else needs the secret', async () => {
  assert.throws(() => createServer({ manager: {}, secret: SECRET, deviceId: DEVICE, host: '0.0.0.0' }), /loopback/);
  const t = await boot();
  try {
    assert.equal((await fetch(t.base + '/health')).status, 200);
    assert.deepEqual(await (await fetch(t.base + '/health')).json(), { ok: true });
    const v = await (await fetch(t.base + '/version')).json();
    assert.equal(v.name, 'edith-runner');
    for (const [m, p] of [['GET', '/status'], ['GET', '/jobs'], ['POST', '/run'], ['POST', '/jobs'], ['GET', '/jobs/job_abcdef123']]) {
      const r = await fetch(t.base + p, { method: m, headers: { 'content-type': 'application/json' }, body: m === 'POST' ? '{}' : undefined });
      assert.equal(r.status, 401, m + ' ' + p);
    }
    assert.equal((await t.call('GET', '/status', undefined, { authorization: 'Bearer wrong' + 'x'.repeat(40) })).status, 401);
    assert.equal((await t.call('GET', '/status', undefined, { authorization: SECRET })).status, 401);
    const st = await t.call('GET', '/status');
    assert.equal(st.status, 200); assert.equal(st.body.deviceId, DEVICE); assert.equal(st.body.online, true);
    assert.ok(!JSON.stringify(st.body).includes(SECRET));
    assert.equal(st.headers.get('cache-control'), 'no-store');
    assert.match(st.headers.get('x-request-id'), /^req_/);
    assert.equal((await t.call('GET', '/status', undefined, { 'x-request-id': 'my-request-12345' })).headers.get('x-request-id'), 'my-request-12345');
    assert.equal((await t.call('GET', '/nothing')).status, 404);
  } finally { await t.close(); }
});

test('server: failed logins are rate limited', async () => {
  const t = await boot({ rate: { general: 1000, authFail: 3 } });
  try {
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await t.call('GET', '/status', undefined, { authorization: 'Bearer nope' })).status);
    assert.deepEqual(codes, [401, 401, 401, 429, 429]);
    const r = await t.call('GET', '/status', undefined, { authorization: 'Bearer nope' });
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  } finally { await t.close(); }
});

test('server: wrong content type, bad JSON and oversized bodies are refused and the server keeps working', async () => {
  const t = await boot();
  try {
    assert.equal((await t.call('POST', '/jobs', 'x', { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await t.call('POST', '/jobs', '{not json')).status, 400);
    const big = await t.call('POST', '/jobs', JSON.stringify({ command: 'x'.repeat(400_000) }));
    assert.equal(big.status, 413);
    // chunked upload with no content-length: still 413, still no crash
    const status = await new Promise((resolve, reject) => {
      const req = http.request(t.base + '/jobs', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET, 'transfer-encoding': 'chunked' } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', (e) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? resolve(413) : reject(e)));
      for (let i = 0; i < 6; i++) req.write('a'.repeat(60_000));
      req.end();
    });
    assert.equal(status, 413);
    assert.equal((await t.call('GET', '/status')).status, 200);
  } finally { await t.close(); }
});

test('server: /run waits for a short command; /jobs returns at once; output, list and cancel work', async () => {
  const t = await boot();
  try {
    const r = await t.call('POST', '/run', { command: 'echo hi; echo err >&2', approval: approve(t.ws) });
    assert.equal(r.status, 200); assert.equal(r.body.job.status, 'succeeded'); assert.equal(r.body.stdout, 'hi\n'); assert.equal(r.body.stderr, 'err\n');
    const j = await t.call('POST', '/jobs', { command: 'sleep 300', approval: approve(t.ws) });
    assert.equal(j.status, 202);
    const id = j.body.jobId;
    await until(async () => (await t.call('GET', '/jobs/' + id)).body.job.status === 'running');
    assert.equal((await t.call('GET', '/jobs')).body.jobs.some((x) => x.jobId === id), true);
    assert.equal((await t.call('POST', '/jobs/' + id + '/cancel')).status, 202);
    await until(async () => (await t.call('GET', '/jobs/' + id)).body.job.status === 'cancelled');
    assert.equal((await t.call('POST', '/jobs/' + id + '/cancel')).status, 409);
    const out = await t.call('GET', '/jobs/' + r.body.job.jobId + '/output?stream=stdout&offset=1&limit=10');
    assert.equal(out.body.data, 'i\n'); assert.equal(out.body.done, true);
    assert.equal((await t.call('GET', '/jobs/bad!id')).status, 400);
    assert.equal((await t.call('GET', '/jobs/job_unknown123')).status, 404);
    assert.equal((await t.call('GET', '/jobs/' + id + '/cancel')).status, 405);
    const refused = await t.call('POST', '/run', { command: 'echo x' });
    assert.equal(refused.status, 403); assert.equal(refused.body.code, 'approval_missing');
  } finally { await t.close(); }
});

// ---- callbacks ------------------------------------------------------------------------------------------------
const CB = 'callback-secret-'.padEnd(40, 'c');
function outboxFor(dir, fetchFn, over = {}) {
  let t = 1_000_000;
  const o = new Outbox({ dir, url: 'https://example.test/cb', secret: CB, deviceId: DEVICE, fetchFn, now: () => t, random: () => 0.5, baseMs: 1000, maxMs: 8000, ...over });
  o.advance = (ms) => { t += ms; };
  return o;
}
const dirFor = () => fs.mkdtempSync(path.join(os.tmpdir(), 'edith-ob-'));

test('outbox: events are signed, stored first and removed only after a 2xx', async () => {
  const dir = dirFor();
  const seen = [];
  const o = outboxFor(dir, async (url, init) => { seen.push({ url, init }); return new Response('{}', { status: 200 }); });
  try {
    o.enqueue('job.completed', { job: { jobId: 'job_1' } });
    assert.equal(o.pending(), 1);
    await o.pump();
    assert.equal(seen.length, 1); assert.equal(o.pending(), 0);
    const { headers, body } = seen[0].init;
    assert.equal(verifyBody(CB, headers['x-edith-timestamp'], body, headers['x-edith-signature'], 1_000_000), true);
    assert.equal(JSON.parse(body).eventId, headers['x-edith-event-id']);
    assert.equal(seen[0].init.redirect, 'error');
    assert.equal(verifyBody('wrong'.padEnd(40, 'w'), headers['x-edith-timestamp'], body, headers['x-edith-signature'], 1_000_000), false);
  } finally { o.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('outbox: network loss and 5xx are retried with growing, jittered waits and nothing is lost across a restart', async () => {
  const dir = dirFor();
  let mode = 'down'; const calls = [];
  const f = async () => { calls.push(mode); if (mode === 'down') throw new Error('offline'); if (mode === '500') return new Response('x', { status: 500 }); return new Response('{}', { status: 200 }); };
  const o = outboxFor(dir, f);
  try {
    o.enqueue('job.completed', { job: { jobId: 'job_1' } });
    await o.pump();
    assert.equal(o.pending(), 1);
    const ev1 = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((x) => x.endsWith('.json'))), 'utf8'));
    assert.equal(ev1.attempts, 1);
    assert.ok(ev1.nextAt > 1_000_000);
    await o.pump(); // not due yet: no new call
    assert.equal(calls.length, 1);
    o.advance(60_000); mode = '500';
    await o.pump();
    const ev2 = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((x) => x.endsWith('.json'))), 'utf8'));
    assert.equal(ev2.attempts, 2);
    assert.ok(ev2.nextAt - 1_060_000 > ev1.nextAt - 1_000_000, 'the wait grows');
    assert.ok(ev2.nextAt - 1_060_000 <= 8000);
    o.stop();
    const o2 = outboxFor(dir, f); // a "restarted" runner finds the pending event
    assert.equal(o2.pending(), 1);
    o2.advance(200_000); mode = "ok";
    await o2.pump();
    assert.equal(o2.pending(), 0);
    o2.stop();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('outbox: 401/403 stops retries (UNAUTHORIZED); other 4xx goes to dead/; resume works', async () => {
  const dir = dirFor();
  let status = 401; let n = 0;
  const o = outboxFor(dir, async () => { n++; return new Response('{}', { status }); });
  try {
    o.enqueue('job.completed', { job: { jobId: 'job_1' } });
    await o.pump();
    assert.equal(o.authFailed, true); assert.equal(o.pending(), 1); assert.equal(n, 1);
    await o.pump(); assert.equal(n, 1, 'no retry after unauthorized');
    status = 200; o.resume(); await o.pump();
    assert.equal(o.pending(), 0); assert.equal(o.authFailed, false);
    status = 400; o.enqueue('job.completed', { job: { jobId: 'job_2' } }); await o.pump();
    assert.equal(o.pending(), 0); assert.equal(fs.readdirSync(path.join(dir, 'dead')).length, 1);
    assert.equal(await o.sendNow('device.heartbeat', {}), false);
  } finally { o.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- credentials and device identity ----------------------------------------------------------------------------
test('secrets: env file must be owner-only, parses simply, device id is stable, short secrets are refused', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-sec-'));
  try {
    const dir = path.join(root, 'cfg'); fs.mkdirSync(dir, { mode: 0o700 });
    const f = path.join(dir, 'env');
    fs.writeFileSync(f, '# comment\nCLI_BRIDGE_SECRET="abc123"\nexport EDITH_X=\'y z\'\nBAD LINE\nPLAIN=value\n', { mode: 0o644 });
    fs.chmodSync(f, 0o644);
    assert.throws(() => loadEnvFile(f), /chmod 600/);
    fs.chmodSync(f, 0o600);
    assert.deepEqual(loadEnvFile(f), { CLI_BRIDGE_SECRET: 'abc123', EDITH_X: 'y z', PLAIN: 'value' });
    fs.chmodSync(dir, 0o755);
    assert.throws(() => checkOwnerOnly(f), /chmod 700/);
    fs.chmodSync(dir, 0o700);
    const id = getDeviceId(dir);
    assert.match(id, /^dev_/); assert.equal(getDeviceId(dir), id);
    assert.match(secretProblem('X', 'short'), /at least 32/);
    assert.equal(secretProblem('X', 'x'.repeat(40)), null);
    assert.match(secretProblem('X', ''), /not set/);
    assert.ok(signBody(CB, '1', 'b').startsWith('sha256='));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
