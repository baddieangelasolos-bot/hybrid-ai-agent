// Saved terminal session and the local git commands (/diff, /git). Nothing here talks to the app.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { redact } from '../src/redact.mjs';

export function saveSession(file, history) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file + '.tmp', JSON.stringify(history.slice(-60), (_, v) => (typeof v === 'string' ? redact(v) : v)), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}

export function loadSession(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

const ARGS = { '/git': ['status', '--short', '--branch'], '/diff': ['diff', '--no-ext-diff', '--no-textconv', '--no-color'] };

/** Read-only git in the workspace. No hooks, external diff tools or inherited tokens. */
export function gitInfo(command, root) {
  try {
    const out = execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...ARGS[command]], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1_000_000, timeout: 30_000 });
    return redact(out).slice(0, 20_000) || 'No changes.';
  } catch (e) {
    return 'git: ' + redact(String(e.stderr || e.message)).split('\n')[0];
  }
}
