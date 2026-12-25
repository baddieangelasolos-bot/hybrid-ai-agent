// Edith Code: the tool side (T32, T34). Runs on the phone only. Every change and every command needs the owner's yes.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { classify, hardBlock, touchesProtectedPath } from '../src/policy.mjs';
import { redact } from '../src/redact.mjs';

export const MAX_STEPS = 25;
export const MAX_FAILURES = 5;
const tail = (s, n = 8000) => (s.length > n ? '…' + s.slice(-n) : s);

/** Resolves a path and refuses anything that leaves the workspace, also through links. */
export function inside(root, p) {
  const base = fs.realpathSync(root);
  const full = path.resolve(base, String(p || '.'));
  let probe = full;
  const rest = [];
  while (!fs.existsSync(probe)) {
    if (fs.lstatSync(probe, { throwIfNoEntry: false })) throw new Error('That path is a broken link.');
    rest.unshift(path.basename(probe));
    probe = path.dirname(probe);
  }
  const real = path.join(fs.realpathSync(probe), ...rest);
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error('That path is outside the workspace.');
  return real;
}

export function diff(before, after) {
  const a = before.split('\n'), b = after.split('\n');
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const cut = (l, sign) => l.slice(0, 40).map((x) => sign + x).concat(l.length > 40 ? [sign + '… ' + (l.length - 40) + ' more lines'] : []);
  return ['@@ line ' + (s + 1), ...cut(a.slice(s, a.length - e), '- '), ...cut(b.slice(s, b.length - e), '+ ')].join('\n');
}

function exec(command, cwd, timeoutMs, signal) {
  return new Promise((resolve) => {
    const env = {};
    for (const k of ['PATH', 'HOME', 'LANG', 'TERM', 'PREFIX', 'TMPDIR']) if (process.env[k]) env[k] = process.env[k];
    const child = spawn('sh', ['-c', command], { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', why = null;
    const add = (d) => { out = (out + d).slice(-20000); };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const kill = (reason) => { why = reason; try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const timer = setTimeout(() => kill('timed out'), timeoutMs);
    const onAbort = () => kill('cancelled');
    signal?.addEventListener('abort', onAbort, { once: true });
    const done = (code, err) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve({ ok: code === 0 && !why, exitCode: code, ...(why ? { stopped: why } : {}), output: tail(redact(err ? String(err.message) : out)) }); };
    child.on('error', (e) => done(null, e));
    child.on('close', (code) => done(code));
  });
}

/** Runs one tool call. `approve(title, detail)` must resolve true before anything changes. */
export async function runTool(call, { root, mode, approve, protectedPaths = [], timeoutMs = 600_000, signal }) {
  const i = call.input ?? {};
  try {
    if (call.name === 'list_files') {
      return { ok: true, files: fs.readdirSync(inside(root, i.path), { withFileTypes: true }).slice(0, 200).map((d) => d.name + (d.isDirectory() ? '/' : '')) };
    }
    if (call.name === 'read_file') {
      const f = inside(root, i.path);
      if (fs.statSync(f).size > 1_000_000) return { ok: false, error: 'The file is too large.' };
      return { ok: true, content: redact(fs.readFileSync(f, 'utf8')).slice(0, 40000) };
    }
    if (mode !== 'build') return { ok: false, error: 'Plan mode is read-only.' };
    if (call.name === 'write_file') {
      const f = inside(root, i.path);
      if (path.relative(fs.realpathSync(root), f).split(path.sep).includes('.git')) return { ok: false, error: 'Files inside .git cannot be written.' };
      const before = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
      const content = String(i.content ?? '');
      if (!(await approve('Write ' + i.path, diff(before, content)))) return { ok: false, error: 'The owner said no.' };
      if ((fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '') !== before) return { ok: false, error: 'The file changed while waiting. Read it again.' };
      fs.mkdirSync(path.dirname(f), { recursive: true });
      const tmp = f + '.edith-tmp';
      fs.writeFileSync(tmp, content, { flag: 'wx', mode: before ? fs.statSync(f).mode : 0o644 });
      fs.renameSync(tmp, f);
      return { ok: true, verified: fs.readFileSync(f, 'utf8') === content };
    }
    if (call.name === 'run_command') {
      const command = String(i.command ?? '');
      const block = hardBlock(command);
      if (block) return { ok: false, error: 'Blocked, no approval can allow it: ' + (block.reason ?? block) };
      if (touchesProtectedPath(command, protectedPaths)) return { ok: false, error: 'Blocked: the command touches private files.' };
      if (!(await approve('Run a command (' + [...classify(command)].join(', ') + ')', command + '\nfolder: ' + root + '\nwhy: ' + (i.reason ?? '')))) return { ok: false, error: 'The owner said no.' };
      return await exec(command, fs.realpathSync(root), timeoutMs, signal);
    }
    return { ok: false, error: 'Unknown tool.' };
  } catch (e) {
    return { ok: false, error: redact(e.message).slice(0, 300) };
  }
}

/** One owner request: ask the model, run its tools, send the results back, until it stops or a limit is hit. */
export async function turn(history, ask, ctx) {
  let failures = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await ask({ mode: ctx.mode, messages: history }, ctx.signal);
    history.push(...r.messages);
    if (!r.toolCalls.length) return { stopped: 'done' };
    const results = [];
    for (const call of r.toolCalls) {
      const value = failures >= MAX_FAILURES ? { ok: false, error: 'Retry limit reached. Stop and report.' } : await runTool(call, ctx);
      if (call.name === 'run_command' && value.exitCode !== undefined && !value.ok) failures++;
      ctx.show?.(call, value);
      results.push({ type: 'tool-result', toolCallId: call.id, toolName: call.name, output: { type: 'json', value } });
    }
    history.push({ role: 'tool', content: results });
    if (failures >= MAX_FAILURES) return { stopped: 'retry_limit' };
  }
  return { stopped: 'step_limit' };
}

/** Calls /api/cli and reads its line-by-line answer. */
export function client(url, token, onText, fetchFn = globalThis.fetch) {
  return async (body, signal) => {
    const res = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body), signal });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.message || 'EDITH answered with status ' + res.status);
    }
    const dec = new TextDecoder();
    let buf = '', done = null;
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let n;
      while ((n = buf.indexOf('\n')) >= 0) {
        const line = JSON.parse(buf.slice(0, n));
        buf = buf.slice(n + 1);
        if (line.t === 'text') onText(line.v);
        else if (line.t === 'error') throw new Error(line.message);
        else done = line;
      }
    }
    if (!done) throw new Error('The connection dropped before the answer finished.');
    return done;
  };
}
