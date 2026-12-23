// EDITH runner supervisor (T28), in Node so process-group handling works on every shell (Termux's dash cannot signal groups).
// Starts the runner (and the Cloudflare tunnel when cloudflared is installed), restarts each with a bounded backoff, keeps small
// logs, refuses to run twice, and stops everything (whole process groups) on SIGTERM/SIGINT. It never reads or prints a secret.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOwnerOnly } from './secrets.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const E = process.env;
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const data = E.EDITH_RUNNER_DATA || path.join(os.homedir(), '.edith-runner');
const envFile = E.EDITH_RUNNER_ENV_FILE || path.join(data, 'env');
const logDir = path.join(data, 'logs');
const lock = path.join(data, 'supervisor.lock');
const backoffMax = num(E.EDITH_BACKOFF_MAX, 60) * 1000;
const stableMs = num(E.EDITH_STABLE_SECS, 60) * 1000;
const stopGraceMs = num(E.EDITH_STOP_GRACE, 10) * 1000;
const runnerCmd = E.EDITH_RUNNER_CMD || 'node ' + JSON.stringify(path.join(HERE, 'main.mjs'));
let tunnelCmd = E.EDITH_TUNNEL_CMD || '';
if (!tunnelCmd && (E.EDITH_TUNNEL ?? '1') === '1') {
  const has = spawnSync('sh', ['-c', 'command -v cloudflared'], { stdio: 'ignore' }).status === 0;
  if (has) tunnelCmd = 'cloudflared tunnel --no-autoupdate run ' + (E.EDITH_TUNNEL_NAME || 'edith-cli');
}

const die = (code, msg) => { console.error(msg); process.exit(code); };
fs.mkdirSync(logDir, { recursive: true, mode: 0o700 });
try { fs.chmodSync(data, 0o700); fs.chmodSync(logDir, 0o700); } catch { /* not ours to change */ }
if (!fs.existsSync(envFile)) die(2, 'No settings file at ' + envFile + '. Run runner/bootstrap.sh first (it creates it with the right permissions).');
try { checkOwnerOnly(envFile); } catch (e) { die(2, e.message); }

const say = (m) => { try { fs.appendFileSync(path.join(logDir, 'supervisor.log'), new Date().toISOString().slice(0, 19) + ' ' + m + '\n'); } catch { /* ignore */ } };

function acquire() {
  for (let i = 0; i < 2; i++) {
    try { fs.mkdirSync(lock, { mode: 0o700 }); fs.writeFileSync(path.join(lock, 'pid'), String(process.pid)); return true; } catch { /* exists */ }
    let old = 0;
    try { old = Number(fs.readFileSync(path.join(lock, 'pid'), 'utf8')); } catch { /* unreadable: treat as stale */ }
    let alive = false;
    try { if (old) { process.kill(old, 0); alive = true; } } catch { alive = false; }
    if (alive) die(3, 'The runner supervisor is already running (pid ' + old + ').');
    fs.rmSync(lock, { recursive: true, force: true });
  }
  return false;
}
if (!acquire()) die(3, 'Could not take the supervisor lock.');

function rotate(f) {
  try {
    if (fs.statSync(f).size > 1_000_000) { const b = fs.readFileSync(f); fs.writeFileSync(f, b.subarray(b.length - 200_000)); }
  } catch { /* no log yet */ }
}
const killGroup = (pid, sig) => { try { process.kill(-pid, sig); } catch { try { process.kill(pid, sig); } catch { /* gone */ } } };

let stopping = false;
const running = new Map(); // name -> { child, wake }

async function supervise(name, cmd) {
  let delay = 1000;
  const logFile = path.join(logDir, name + '.log');
  while (!stopping) {
    rotate(logFile);
    const fd = fs.openSync(logFile, 'a', 0o600);
    const started = Date.now();
    const child = spawn('sh', ['-c', 'exec ' + cmd], { detached: true, stdio: ['ignore', fd, fd] });
    fs.closeSync(fd);
    const entry = { child, wake: null };
    running.set(name, entry);
    const code = await new Promise((r) => { child.on('exit', (c, s) => r(c ?? s)); child.on('error', () => r('spawn-error')); });
    if (child.pid) killGroup(child.pid, 'SIGKILL'); // whatever the program left behind
    running.delete(name);
    if (stopping) return;
    const ran = Date.now() - started;
    if (ran >= stableMs) delay = 1000;
    say(name + ' exited with code ' + code + ' after ' + Math.round(ran / 1000) + 's; restarting in ' + Math.round(delay / 1000) + 's');
    await new Promise((r) => { const t = setTimeout(r, delay); entry.wake = () => { clearTimeout(t); r(); }; running.set(name + ':wait', entry); });
    running.delete(name + ':wait');
    delay = Math.min(delay * 2, backoffMax);
  }
}

async function stop() {
  if (stopping) return;
  stopping = true;
  say('stopping');
  const kids = [...running.values()].filter((e) => e.child && e.child.exitCode === null && e.child.signalCode === null && e.child.pid);
  for (const e of running.values()) e.wake?.();
  for (const e of kids) killGroup(e.child.pid, 'SIGTERM');
  const until = Date.now() + stopGraceMs;
  while (kids.some((e) => e.child.exitCode === null && e.child.signalCode === null) && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  for (const e of kids) killGroup(e.child.pid, 'SIGKILL');
  fs.rmSync(lock, { recursive: true, force: true });
  process.exit(0);
}
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, stop);

say('starting (runner: yes, tunnel: ' + (tunnelCmd ? 'yes' : 'no') + ')');
const loops = [supervise('runner', runnerCmd)];
if (tunnelCmd) loops.push(supervise('tunnel', tunnelCmd));
await Promise.all(loops);
