// T35: the real runner program and the real app logic talking over local HTTP. Only the tunnel and Vercel are left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MemoryStore } from '../lib/durable/store';
import { RunnerClient } from '../lib/runner/protocol';
import { createTask, decide, getTask, handleCallback, type Deps } from '../lib/tasks/api';
import { loadRunnerConfig, savePairing } from '../lib/tasks/pairing';

const secrets = { bridgeSecret: 'b'.repeat(43), callbackSecret: 'c'.repeat(43), cliToken: 't'.repeat(43) };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('pairing is stored encrypted and read back; only quick-tunnel addresses are taken', async () => {
  const db = new MemoryStore();
  const env = { APP_PASSWORD: 'password123', EDITH_KV_TOKEN: 'k'.repeat(32) };
  assert.ok(await savePairing(db, secrets, env));
  const raw = await db.get('runner/pairing');
  assert.ok(raw.ok && raw.value && !raw.value.value.includes(secrets.bridgeSecret));
  await db.put('runner/url', 'https://evil.example.com');
  const c = await loadRunnerConfig(env, db);
  assert.equal(c.bridgeSecret, secrets.bridgeSecret);
  assert.equal(c.bridgeUrl, '');
  assert.equal((await loadRunnerConfig({ ...env, APP_PASSWORD: 'changed-pass' }, db)).bridgeSecret, '');
});

test('create, approve, run on the real runner, result comes back', { timeout: 30_000 }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-'));
  const db = new MemoryStore();
  const app = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', async () => {
      const r = await handleCallback(deps, raw, new Headers(req.headers as Record<string, string>));
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.body));
    });
  });
  await new Promise<void>((r) => app.listen(0, '127.0.0.1', r));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const runner: import('node:child_process').ChildProcess = spawn('node', ['runner/src/main.mjs'], { env: { NODE_ENV: 'test', PATH: process.env.PATH, HOME: home, CLI_BRIDGE_SECRET: secrets.bridgeSecret, EDITH_RUNNER_CALLBACK_SECRET: secrets.callbackSecret, EDITH_CALLBACK_URL: 'http://127.0.0.1:' + (app.address() as { port: number }).port, EDITH_RUNNER_PORT: String(port) }, stdio: 'ignore' as const });
  // the client insists on https; here the same requests go to localhost
  const local = async (u: string, i?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const res = await fetch(u.replace('https://runner.test', 'http://127.0.0.1:' + port), i);
    return { ok: res.ok, status: res.status, url: u, contentType: 'application/json', text: await res.text(), truncated: false };
  };
  const client = RunnerClient.fromEnv({ CLI_BRIDGE_URL: 'https://runner.test', CLI_BRIDGE_SECRET: secrets.bridgeSecret }, local);
  const deps: Deps = { db, runner: client, secret: secrets.bridgeSecret, callbackSecret: secrets.callbackSecret };
  try {
    for (let i = 0; i < 50 && !(await client!.status()).ok; i++) await sleep(200);
    const c = await createTask(deps, { idempotencyKey: 'key-e2e-0001', conversationId: 'c', command: 'echo hello-from-phone', actionSummary: 'say hello', commandClasses: ['read', 'other'], executionMode: 'build' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    const id = (c.body.result as { task: { taskId: string } }).task.taskId;
    const a = await decide(deps, id, { decision: 'approve' });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    let task = { state: '', result: {} as { stdoutTail?: string } };
    for (let i = 0; i < 60 && task.state !== 'succeeded'; i++) { await sleep(250); task = (await getTask(deps, id)).body.task as typeof task; }
    assert.equal(task.state, 'succeeded');
    assert.match(task.result.stdoutTail ?? '', /hello-from-phone/);
  } finally {
    runner.kill('SIGKILL');
    app.close();
  }
});
