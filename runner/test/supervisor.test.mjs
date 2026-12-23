import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { alive, until } from './helpers.mjs';

const START = path.resolve(import.meta.dirname, '..', 'start.sh');
function env(dir, extra = {}) {
  const data = path.join(dir, 'data');
  fs.mkdirSync(data, { recursive: true, mode: 0o700 });
  const f = path.join(data, 'env');
  fs.writeFileSync(f, 'CLI_BRIDGE_SECRET=' + 'x'.repeat(40) + '\n', { mode: 0o600 });
  return { ...process.env, HOME: dir, EDITH_RUNNER_DATA: data, EDITH_TUNNEL: '0', EDITH_BACKOFF_MAX: '2', EDITH_STABLE_SECS: '30', ...extra };
}
const logOf = (dir, n) => { try { return fs.readFileSync(path.join(dir, 'data', 'logs', n), 'utf8'); } catch { return ''; } };

test('supervisor: refuses a missing or world-readable settings file, and never prints a secret', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-sup-'));
  try {
    const e = env(dir);
    fs.chmodSync(path.join(dir, 'data', 'env'), 0o644);
    const r = spawnSync('sh', [START], { env: e, encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 2); assert.match(r.stderr, /chmod 600/); assert.ok(!r.stderr.includes('x'.repeat(40)));
    fs.rmSync(path.join(dir, 'data', 'env'));
    const r2 = spawnSync('sh', [START], { env: e, encoding: 'utf8', timeout: 5000 });
    assert.equal(r2.status, 2); assert.match(r2.stderr, /bootstrap/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('supervisor: restarts a crashing program with a growing, capped wait; one copy at a time; stops everything on SIGTERM', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-sup-'));
  const pidFile = path.join(dir, 'runner.pid');
  const e = env(dir, { EDITH_RUNNER_CMD: `sh -c 'echo $$ >> ${pidFile}; exit 1'` });
  const sup = spawn('sh', [START], { env: e, stdio: 'ignore' });
  try {
    await until(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8').trim().split('\n').length >= 3, 12000);
    const log = logOf(dir, 'supervisor.log');
    assert.match(log, /runner exited with code 1 after \d+s; restarting in 1s/);
    assert.match(log, /restarting in 2s/);
    assert.ok(!/restarting in 4s/.test(log), 'the wait is capped');
    const second = spawnSync('sh', [START], { env: e, encoding: 'utf8', timeout: 5000 });
    assert.equal(second.status, 3); assert.match(second.stderr, /already running/);
    assert.ok(fs.existsSync(path.join(dir, 'data', 'supervisor.lock')));
  } finally {
    sup.kill('SIGTERM');
    await new Promise((r) => sup.on('exit', r));
  }
  assert.ok(!fs.existsSync(path.join(dir, 'data', 'supervisor.lock')), 'lock removed on exit');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('supervisor: stopping it stops the supervised program and its child; a stale lock does not block a new start', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-sup-'));
  const pidFile = path.join(dir, 'long.pid');
  const e = env(dir, { EDITH_RUNNER_CMD: `sh -c 'sleep 300 & echo $! > ${pidFile}; wait'` });
  fs.mkdirSync(path.join(dir, 'data', 'supervisor.lock'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'supervisor.lock', 'pid'), '2147483000');
  const sup = spawn('sh', [START], { env: e, stdio: 'ignore' });
  try {
    const pid = Number(await until(() => (fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8').trim() : null), 8000));
    assert.ok(alive(pid));
    sup.kill('SIGTERM');
    await new Promise((r) => sup.on('exit', r));
    await until(() => !alive(pid), 4000).catch(() => { try { process.kill(pid, 'SIGKILL'); } catch {} throw new Error('the supervised child outlived the supervisor'); });
  } finally { try { sup.kill('SIGKILL'); } catch {} fs.rmSync(dir, { recursive: true, force: true }); }
});
