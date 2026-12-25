// `edith cli`: starts the tunnel and the runner together. The tunnel address is sent to EDITH by the runner itself.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.join(os.homedir(), '.edith-runner');
const file = path.join(dir, 'tunnel.url');
const here = path.dirname(fileURLToPath(import.meta.url));
fs.rmSync(file, { force: true });

let runner = null;
let stopping = false;
const port = process.env.EDITH_RUNNER_PORT || '8787';
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', 'http://127.0.0.1:' + port], { stdio: ['ignore', 'pipe', 'pipe'] });
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  tunnel.kill();
  runner?.kill('SIGTERM');
  fs.rmSync(file, { force: true });
  process.exitCode = code;
};
tunnel.on('error', () => { console.error('cloudflared is not installed. Run: pkg install cloudflared'); stop(2); });
tunnel.on('exit', () => { if (!stopping) { console.error('The tunnel stopped. Run edith cli again.'); stop(1); } });
let seen = '';
const read = (d) => {
  seen = (seen + d).slice(-4000);
  const url = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(seen)?.[0];
  if (!url || runner) return;
  fs.writeFileSync(file, url, { mode: 0o600 });
  console.log('Tunnel ready. Starting the runner. Keep this window open.');
  runner = spawn('sh', [path.join(here, '..', 'start.sh')], { stdio: 'inherit' });
  runner.on('exit', (c) => stop(c ?? 1));
};
tunnel.stdout.on('data', read);
tunnel.stderr.on('data', read);
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
