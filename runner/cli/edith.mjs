#!/usr/bin/env node
// Edith Code in the terminal. Usage: edith code ["one question"]
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { loadEnvFile } from '../src/secrets.mjs';
import { client, turn } from './agent.mjs';
import { jobLine, jobList } from './local.mjs';
import { gitInfo, loadSession, saveSession } from './session.mjs';

const home = os.homedir();
const envFile = process.env.EDITH_RUNNER_ENV_FILE || path.join(home, '.edith-runner', 'env');
let cfg;
try { cfg = loadEnvFile(envFile); } catch (e) { console.error('Cannot read the settings. Run runner/bootstrap.sh first.\n' + e.message); process.exit(2); }
const url = (cfg.EDITH_APP_URL || 'https://hybrid-ai-agent.vercel.app') + '/api/cli';
if (!url.startsWith('https://') || !cfg.EDITH_CLI_TOKEN) { console.error('EDITH_APP_URL must be https and EDITH_CLI_TOKEN must be set.'); process.exit(2); }

const color = process.stdout.isTTY ? (n, s) => '\x1b[' + n + 'm' + s + '\x1b[0m' : (_, s) => s;
// text from the model or files must not steer the terminal
const clean = (s) => String(s).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '');
const root = cfg.EDITH_WORKSPACES || path.join(home, 'edith-workspace');
fs.mkdirSync(root, { recursive: true });
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const history = [];
const saved = path.join(home, '.edith-code', 'session.json');
let mode = 'plan';
let abort = null;
rl.on('SIGINT', () => (abort ? abort.abort() : process.exit(0)));

const approve = async (title, detail) => {
  if (!process.stdin.isTTY) return false;
  console.log(color(33, '\n┌ ' + clean(title)) + '\n' + clean(detail) + '\n' + color(33, '└'));
  return (await rl.question('Allow this? (y/N) ', { signal: abort?.signal })).trim().toLowerCase() === 'y';
};
const ask = client(url, cfg.EDITH_CLI_TOKEN, (t) => process.stdout.write(clean(t)));
const show = (c, v) => console.log(color(v.ok ? 32 : 31, '\n• ' + c.name + ' ' + clean(c.input?.path ?? c.input?.command ?? '') + (v.ok ? ' ✓' : ' ✗ ' + clean(v.error ?? v.stopped ?? 'exit ' + v.exitCode))));

async function send(text) {
  const mark = history.length;
  history.push({ role: 'user', content: text });
  abort = new AbortController();
  try {
    const r = await turn(history, ask, { root, mode, approve, show, signal: abort.signal, protectedPaths: [path.join(home, '.edith-code'), envFile, path.join(home, '.ssh'), path.join(home, '.edith-runner')] });
    saveSession(saved, history);
    if (r.stopped !== 'done') console.log(color(31, '\nStopped: ' + r.stopped.replace('_', ' ') + '. Check what still fails.'));
  } catch (e) {
    history.length = mark; // keep the history valid
    console.log(color(31, '\n' + (abort.signal.aborted ? 'Cancelled.' : clean(e.message))));
  }
  abort = null;
  console.log();
}

console.log(color(36, 'EDITH CODE') + '  folder: ' + root + '\nType /help for commands.');
if (process.argv[2]) {
  await send(process.argv.slice(2).join(' '));
} else {
  for (;;) {
    const line = (await rl.question(color(mode === 'plan' ? 34 : 33, '[' + mode.toUpperCase() + '] › ')).catch(() => '/exit')).trim();
    if (!line) continue;
    if (line === '/exit') break;
    else if (line === '/clear') { history.length = 0; console.log('Cleared.'); }
    else if (line === '/mode plan' || line === '/mode build') mode = line.slice(6);
    else if (line === '/status') console.log('mode ' + mode + ' · folder ' + root + ' · ' + history.length + ' messages');
    else if (line === '/resume') { history.splice(0, history.length, ...loadSession(saved)); console.log(history.length ? 'Resumed ' + history.length + ' messages.' : 'No saved session.'); }
    else if (line === '/tasks') console.log(clean(jobList(process.env.EDITH_RUNNER_DATA || path.join(home, '.edith-runner')).map(jobLine).join('\n') || 'No tasks yet.'));
    else if (line === '/git' || line === '/diff') console.log(clean(gitInfo(line, root)));
    else if (line.startsWith('/')) console.log('/mode plan|build  /status  /git  /diff  /tasks  /resume  /clear  /exit   Ctrl+C stops the current answer.');
    else await send(line);
  }
}
rl.close();
