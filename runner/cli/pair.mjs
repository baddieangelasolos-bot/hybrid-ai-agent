// One time: log in to EDITH with the app password and hand over this phone's secrets. The password is not saved.
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { loadEnvFile } from '../src/secrets.mjs';

export async function pair(cfg, password, fetchFn = fetch) {
  const app = cfg.EDITH_APP_URL;
  if (!app?.startsWith('https://')) throw new Error('EDITH_APP_URL must start with https://');
  const post = (p, body, cookie) => fetchFn(app + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: app, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const login = await post('/api/auth', { password });
  if (!login.ok) throw new Error((await login.json().catch(() => ({}))).message || 'Login failed (' + login.status + ').');
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  const res = await post('/api/runner/pair', { bridgeSecret: cfg.CLI_BRIDGE_SECRET, callbackSecret: cfg.EDITH_RUNNER_CALLBACK_SECRET, cliToken: cfg.EDITH_CLI_TOKEN }, cookie);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Pairing failed (' + res.status + ').');
}

if (import.meta.url === 'file://' + process.argv[1]) {
  let hide = false;
  const out = new Writable({ write(c, _e, done) { if (!hide) process.stdout.write(c); done(); } });
  const rl = readline.createInterface({ input: process.stdin, output: out, terminal: true });
  rl.question('EDITH app password (typing stays hidden): ', async (pw) => {
    rl.close();
    try {
      await pair(loadEnvFile(path.join(os.homedir(), '.edith-runner', 'env')), pw);
      console.log('\nPaired. Now run: edith cli');
    } catch (e) {
      console.error('\n' + e.message);
      process.exitCode = 1;
    }
  });
  hide = true;
}
