// Starts the runner. Config comes from an owner-only env file (default ~/.edith-runner/env) or the environment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Outbox } from './callbacks.mjs';
import { JobManager } from './jobs.mjs';
import { redact } from './redact.mjs';
import { MIN_SECRET, getDeviceId, loadEnvFile, secretProblem } from './secrets.mjs';
import { VERSION, createServer } from './server.mjs';

const log = (...a) => console.log(new Date().toISOString(), ...a.map((x) => redact(String(x))));
const home = os.homedir();
const dataDir = process.env.EDITH_RUNNER_DATA || path.join(home, '.edith-runner');
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const envFile = process.env.EDITH_RUNNER_ENV_FILE || path.join(dataDir, 'env');
let cfg = { ...process.env };
if (fs.existsSync(envFile)) {
  try {
    cfg = { ...cfg, ...loadEnvFile(envFile) }; // refuses a file others can read
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}

const problem = secretProblem('CLI_BRIDGE_SECRET', cfg.CLI_BRIDGE_SECRET);
if (problem) { console.error(problem + ' Put it in ' + envFile + ' (chmod 600). Minimum length ' + MIN_SECRET + '.'); process.exit(2); }
const workspaces = cfg.EDITH_WORKSPACES || path.join(home, 'edith-workspace');
fs.mkdirSync(workspaces, { recursive: true, mode: 0o700 });
const deviceId = getDeviceId(dataDir);
const port = Number(cfg.EDITH_RUNNER_PORT || 8787);

let outbox = null;
let manager;
if (cfg.EDITH_CALLBACK_URL && cfg.EDITH_RUNNER_CALLBACK_SECRET) {
  const cp = secretProblem('EDITH_RUNNER_CALLBACK_SECRET', cfg.EDITH_RUNNER_CALLBACK_SECRET);
  if (cp) { console.error(cp); process.exit(2); }
  outbox = new Outbox({ dir: path.join(dataDir, 'outbox'), url: cfg.EDITH_CALLBACK_URL, secret: cfg.EDITH_RUNNER_CALLBACK_SECRET, deviceId, log, onAck: (ev) => { if (ev.type === 'job.completed') manager.markAcked(ev.payload.job.jobId); } });
}
const tail = (job, s) => manager.output(job.jobId, s, Math.max(0, (job[s + 'Bytes'] || 0) - 4096), 4096)?.data ?? '';
manager = new JobManager({
  dataDir, allowedBase: workspaces, deviceId, secret: cfg.CLI_BRIDGE_SECRET, protectedPaths: [envFile, path.join(home, '.ssh'), path.join(home, '.edith-code')], callbacksEnabled: !!outbox, log,
  onEvent: (ev) => { if (outbox) outbox.enqueue(ev.type, { job: ev.job, ...(ev.type === 'job.completed' ? { stdoutTail: tail(ev.job, 'stdout'), stderrTail: tail(ev.job, 'stderr') } : {}) }); },
});
const recovered = manager.recover();
const server = createServer({ manager, secret: cfg.CLI_BRIDGE_SECRET, deviceId, outbox, info: () => ({ workspaces: [workspaces] }) });
server.listen(port, '127.0.0.1', () => log('edith-runner', VERSION, 'listening on 127.0.0.1:' + port, 'device', deviceId, recovered ? '(' + recovered + ' stale jobs marked)' : ''));
if (outbox) {
  outbox.kick(0);
  const tunnelUrl = () => { try { return fs.readFileSync(path.join(dataDir, 'tunnel.url'), 'utf8').trim(); } catch { return ''; } };
  const beat = () => outbox.sendNow('device.heartbeat', { deviceId, runnerVersion: VERSION, busy: manager.active().length > 0, activeJobId: manager.active()[0] ?? null, capabilities: ['run', 'jobs', 'cancel'], bridgeUrl: tunnelUrl() });
  setInterval(beat, 60_000).unref();
  beat();
}
let stopping = false;
const stop = async (sig) => {
  if (stopping) return;
  stopping = true;
  log('stopping on', sig);
  server.close();
  await manager.shutdown();
  outbox?.stop();
  process.exit(0);
};
process.on('SIGTERM', () => stop('SIGTERM'));
process.on('SIGINT', () => stop('SIGINT'));
process.on('uncaughtException', (e) => { log('uncaught', e.stack || e.message); stop('uncaughtException'); });
