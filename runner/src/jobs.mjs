// Durable job manager (T26): accept -> persist -> run outside the request -> persist output and result. Jobs survive a
// runner restart as records: anything that was running is marked interrupted/unknown, never faked as still running.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { approvalSummary, validateApproval } from './approval.mjs';
import { classify, hardBlock, resolveWorkspace, touchesProtectedPath, uncovered } from './policy.mjs';
import { redact } from './redact.mjs';
import { atomicWriteJson, newId, readJson } from './util.mjs';

export const DEFAULT_LIMITS = {
  maxConcurrent: 2, maxQueue: 20, maxStreamBytes: 1_000_000, maxCombinedBytes: 2_000_000,
  runTimeoutMax: 60_000, runTimeoutDefault: 30_000, jobTimeoutMax: 2 * 3600_000, jobTimeoutDefault: 600_000,
  killGraceMs: 5000, pipeGraceMs: 2000, keepJobs: 100, keepMs: 7 * 24 * 3600_000, hardKeepMs: 30 * 24 * 3600_000,
  minFreeDisk: 100_000_000, minFreeMem: 100_000_000, maxCommandLength: 8000,
};
const ENV_ALLOW = ['PATH', 'LANG', 'LC_ALL', 'TZ', 'PREFIX', 'TERMUX_VERSION', 'SHELL'];
const FINAL = new Set(['succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted', 'unknown']);
const IDEM = /^[A-Za-z0-9_.:-]{8,100}$/;
const MARK = '\n[output truncated: size limit reached]\n';

/** Output file with a byte cap. Complete lines are redacted before they are written; a cut never lands inside a UTF-8 character. */
class Sink {
  constructor(file, max, budget, extra) {
    this.file = file; this.max = max; this.budget = budget; this.extra = extra;
    this.bytes = 0; this.truncated = false; this.pending = ''; this.dec = new StringDecoder('utf8');
    fs.writeFileSync(file, '', { mode: 0o600 });
  }
  push(chunk) {
    this.pending += this.dec.write(chunk);
    const i = this.pending.lastIndexOf('\n');
    if (i >= 0) { this.emit(this.pending.slice(0, i + 1)); this.pending = this.pending.slice(i + 1); }
    else if (this.pending.length > 4096) { this.emit(this.pending); this.pending = ''; }
  }
  emit(text) {
    if (this.truncated || !text) return;
    text = redact(text, this.extra);
    const room = Math.max(0, Math.min(this.max - this.bytes, this.budget.left));
    const size = Buffer.byteLength(text);
    if (size <= room) { fs.appendFileSync(this.file, text); this.bytes += size; this.budget.left -= size; return; }
    let out = '';
    let used = 0;
    for (const ch of text) { const b = Buffer.byteLength(ch); if (used + b > room) break; out += ch; used += b; }
    fs.appendFileSync(this.file, out + MARK);
    this.bytes += used; this.budget.left -= used; this.truncated = true;
  }
  end() { this.pending += this.dec.end(); this.emit(this.pending); this.pending = ''; }
}

export class JobManager {
  constructor({ dataDir, allowedBase, deviceId, secret, protectedPaths = [], limits = {}, onEvent = () => {}, callbacksEnabled = false, log = () => {} }) {
    this.dir = path.join(dataDir, 'jobs');
    this.home = path.join(dataDir, 'home');
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(this.home, { recursive: true, mode: 0o700 });
    Object.assign(this, { dataDir, allowedBase, deviceId, secret, protectedPaths: [dataDir, ...protectedPaths], onEvent, callbacksEnabled, log });
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    this.jobs = new Map();
    this.byKey = new Map();
    this.live = new Map(); // jobId -> { child, sinks, timers }
    this.locks = new Set();
    this.closing = false;
    this.waiters = new Map();
  }

  // ---- persistence -----------------------------------------------------------------------------------------
  file(id, name = 'job.json') { return path.join(this.dir, id, name); }
  save(job) { fs.mkdirSync(path.join(this.dir, job.jobId), { recursive: true, mode: 0o700 }); atomicWriteJson(this.file(job.jobId), job); }

  /** Load records after a restart. Stale 'running' records become interrupted/unknown; queued ones run again if still approved. */
  recover() {
    let n = 0;
    for (const id of fs.existsSync(this.dir) ? fs.readdirSync(this.dir) : []) {
      const job = readJson(this.file(id));
      if (!job || job.jobId !== id) continue;
      this.jobs.set(id, job);
      if (job.idempotencyKey) this.byKey.set(job.idempotencyKey, id);
      if (job.status === 'running') {
        let alive = false;
        try { if (job.pid) { process.kill(job.pid, 0); alive = true; } } catch { alive = false; }
        job.status = alive ? 'unknown' : 'interrupted';
        job.phase = 'Runner restarted';
        job.error = { code: alive ? 'runner_restarted_process_alive' : 'runner_restarted', message: alive ? 'The runner restarted while this job was running; its process may still be alive, so the result is unknown.' : 'The runner restarted while this job was running.' };
        job.finishedAt = Date.now();
        this.save(job); this.emit('job.completed', job); n++;
      } else if (job.status === 'queued') {
        const v = validateApproval(job.approvalFull, { secret: this.secret, deviceId: this.deviceId });
        if (!v.ok) { this.finishQueued(job, 'failed', { code: v.code, message: v.reason }); n++; }
      }
    }
    this.schedule();
    this.cleanup();
    return n;
  }

  emit(type, job) {
    try { this.onEvent({ type, job: this.pub(job) }); } catch { /* an event handler must never break a job */ }
  }
  pub(job) {
    const { approvalFull, ...rest } = job;
    return { ...rest, command: redact(job.command, [this.secret]) };
  }

  // ---- accepting work ----------------------------------------------------------------------------------------
  submit(body, mode) {
    const L = this.limits;
    if (this.closing) return { status: 503, body: { ok: false, code: 'shutting_down', error: 'The runner is shutting down.' } };
    const b = body || {};
    const bad = (status, code, error, extra = {}) => ({ status, body: { ok: false, code, error, ...extra } });
    if (typeof b.command !== 'string' || !b.command.trim() || b.command.length > L.maxCommandLength || b.command.includes('\0')) return bad(400, 'bad_command', 'The command must be 1-' + L.maxCommandLength + ' characters of text.');
    if (b.cwd !== undefined && (typeof b.cwd !== 'string' || b.cwd.length > 500 || b.cwd.includes('\0'))) return bad(400, 'bad_cwd', 'Bad working folder.');
    if (b.idempotencyKey !== undefined && (typeof b.idempotencyKey !== 'string' || !IDEM.test(b.idempotencyKey))) return bad(400, 'bad_idempotency_key', 'The idempotency key must be 8-100 characters (letters, digits and _ . : -).');
    if (b.timeoutMs !== undefined && (!Number.isFinite(b.timeoutMs) || b.timeoutMs < 1000)) return bad(400, 'bad_timeout', 'The timeout must be at least 1000 ms.');
    const hash = createHash('sha256').update(b.command + '\0' + (b.cwd || '')).digest('hex');
    if (b.idempotencyKey && this.byKey.has(b.idempotencyKey)) {
      const old = this.jobs.get(this.byKey.get(b.idempotencyKey));
      if (old && old.commandHash !== hash) return bad(409, 'idempotency_conflict', 'That idempotency key was already used for a different command.');
      return { status: 200, body: { ok: true, duplicate: true, jobId: old.jobId, status: old.status } };
    }
    const v = validateApproval(b.approval, { secret: this.secret, deviceId: this.deviceId });
    if (!v.ok) return bad(403, v.code, v.reason);
    const blocked = hardBlock(b.command);
    if (blocked) return bad(403, 'blocked', blocked);
    if (touchesProtectedPath(b.command, this.protectedPaths)) return bad(403, 'protected_path', 'The command mentions a folder the runner keeps private.');
    const ws = resolveWorkspace({ allowedBase: this.allowedBase, workspaceRoot: b.approval.workspaceRoot, cwd: b.cwd });
    if (!ws.ok) return bad(403, 'workspace', ws.reason);
    const classes = [...classify(b.command)];
    const missing = uncovered(classes, b.approval);
    if (missing.length) return bad(403, 'approval_scope', 'The approval does not cover: ' + missing.join(', ') + '.', { missing, classes });
    const queued = [...this.jobs.values()].filter((j) => j.status === 'queued').length;
    if (queued >= L.maxQueue) return bad(429, 'queue_full', 'Too many jobs are waiting. Try again later.');
    const low = this.lowResources();
    if (low) return bad(503, low.code, low.error);
    const max = mode === 'run' ? L.runTimeoutMax : L.jobTimeoutMax;
    const timeoutMs = Math.min(b.timeoutMs ?? (mode === 'run' ? L.runTimeoutDefault : L.jobTimeoutDefault), max);
    const job = {
      jobId: newId('job'), idempotencyKey: b.idempotencyKey || null, commandHash: hash, type: mode, command: b.command, cwd: ws.cwd, workspaceRoot: ws.root,
      classes, status: 'queued', phase: 'Queued', createdAt: Date.now(), startedAt: null, finishedAt: null, durationMs: null, exitCode: null, signal: null,
      pid: null, timeoutMs, cancelRequested: false, stdoutBytes: 0, stderrBytes: 0, truncated: { stdout: false, stderr: false }, artifacts: [], error: null,
      deviceId: this.deviceId, approval: approvalSummary(b.approval), approvalFull: b.approval, taskId: b.approval.taskId,
    };
    this.save(job); // persisted BEFORE the caller is told "accepted"
    this.jobs.set(job.jobId, job);
    if (job.idempotencyKey) this.byKey.set(job.idempotencyKey, job.jobId);
    this.schedule();
    return { status: 202, body: { ok: true, jobId: job.jobId, status: job.status } };
  }

  lowResources() {
    try {
      const s = fs.statfsSync(this.dataDir);
      if (s.bavail * s.bsize < this.limits.minFreeDisk) return { code: 'low_disk', error: 'The phone is low on storage.' };
    } catch { /* unknown: allow */ }
    if (os.freemem() < this.limits.minFreeMem) return { code: 'low_memory', error: 'The phone is low on memory.' };
    return null;
  }

  // ---- running ---------------------------------------------------------------------------------------------
  schedule() {
    if (this.closing) return;
    for (const job of this.jobs.values()) {
      if (this.live.size >= this.limits.maxConcurrent) return;
      if (job.status !== 'queued' || this.locks.has(job.workspaceRoot)) continue;
      this.start(job);
    }
  }

  env(job) {
    const e = { HOME: this.home, TERM: 'dumb', CI: '1', NO_COLOR: '1', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'true', SSH_ASKPASS: 'true', PWD: job.cwd, TMPDIR: os.tmpdir() };
    for (const k of ENV_ALLOW) if (process.env[k]) e[k] = process.env[k];
    return e;
  }

  start(job) {
    // Re-check everything just before use: the approval may have expired while queued, and a symlink may have changed.
    const v = validateApproval(job.approvalFull, { secret: this.secret, deviceId: this.deviceId });
    if (!v.ok) return this.finishQueued(job, 'failed', { code: v.code, message: v.reason });
    const ws = resolveWorkspace({ allowedBase: this.allowedBase, workspaceRoot: job.workspaceRoot, cwd: path.relative(job.workspaceRoot, job.cwd) || '.' });
    if (!ws.ok) return this.finishQueued(job, 'failed', { code: 'workspace', message: ws.reason });
    this.locks.add(job.workspaceRoot);
    job.status = 'running'; job.phase = 'Running'; job.startedAt = Date.now();
    const budget = { left: this.limits.maxCombinedBytes };
    const extra = [this.secret];
    const sinks = { stdout: new Sink(this.file(job.jobId, 'stdout.log'), this.limits.maxStreamBytes, budget, extra), stderr: new Sink(this.file(job.jobId, 'stderr.log'), this.limits.maxStreamBytes, budget, extra) };
    const rec = { sinks, timers: [], done: false, reason: null };
    this.live.set(job.jobId, rec);
    let child;
    try {
      child = spawn('sh', ['-c', job.command], { cwd: ws.cwd, env: this.env(job), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      return this.finish(job, 'failed', { error: { code: 'spawn_error', message: String(e.message).slice(0, 200) } });
    }
    rec.child = child;
    job.pid = child.pid ?? null;
    this.save(job);
    this.emit('job.started', job);
    for (const name of ['stdout', 'stderr']) {
      child[name].on('data', (c) => { try { sinks[name].push(c); } catch (e) { this.log('output write failed', e.message); } });
      child[name].on('error', () => {}); // a broken pipe must not crash the runner
    }
    child.on('error', (e) => this.finish(job, 'failed', { error: { code: 'spawn_error', message: String(e.message).slice(0, 200) } }));
    child.on('exit', (code, signal) => {
      rec.exit = { code, signal };
      // A background grandchild can keep the pipes open after the main process ended: do not wait forever for 'close'.
      rec.timers.push(setTimeout(() => { this.killGroup(job, 'SIGKILL'); try { child.stdout.destroy(); child.stderr.destroy(); } catch { /* ignore */ } this.settle(job); }, this.limits.pipeGraceMs));
    });
    child.on('close', () => this.settle(job));
    rec.timers.push(setTimeout(() => { rec.reason = rec.reason || 'timed_out'; this.terminate(job); }, job.timeoutMs));
  }

  /** Decide the final status once the process is gone. */
  settle(job) {
    const rec = this.live.get(job.jobId);
    if (!rec || rec.done) return;
    const { code, signal } = rec.exit || { code: null, signal: null };
    let status;
    let error = null;
    if (rec.reason === 'timed_out') { status = 'timed_out'; error = { code: 'timeout', message: 'The job ran longer than ' + Math.round(job.timeoutMs / 1000) + ' seconds and was stopped.' }; }
    else if (rec.reason === 'shutdown') { status = 'interrupted'; error = { code: 'runner_shutdown', message: 'The runner was stopped while this job was running.' }; }
    else if (job.cancelRequested) status = 'cancelled';
    else if (code === 0) status = 'succeeded';
    else { status = 'failed'; error = { code: signal ? 'killed_by_signal' : 'nonzero_exit', message: signal ? 'The process was stopped by ' + signal + '.' : 'The command exited with code ' + code + '.' }; }
    this.finish(job, status, { exitCode: code, signal, error });
  }

  killGroup(job, sig) {
    if (!job.pid) return;
    try { process.kill(-job.pid, sig); } catch { try { process.kill(job.pid, sig); } catch { /* already gone */ } }
  }

  /** SIGTERM the whole process group, then SIGKILL after the grace period. */
  terminate(job) {
    const rec = this.live.get(job.jobId);
    if (!rec || rec.done) return;
    this.killGroup(job, 'SIGTERM');
    rec.timers.push(setTimeout(() => this.killGroup(job, 'SIGKILL'), this.limits.killGraceMs));
  }

  finishQueued(job, status, error) {
    job.status = status; job.phase = 'Finished'; job.error = error; job.finishedAt = Date.now(); job.durationMs = 0;
    this.save(job); this.emit('job.completed', job); this.resolveWaiters(job);
  }

  finish(job, status, { exitCode = null, signal = null, error = null } = {}) {
    const rec = this.live.get(job.jobId);
    if (rec) {
      if (rec.done) return;
      rec.done = true;
      for (const t of rec.timers) clearTimeout(t);
      this.killGroup(job, 'SIGKILL'); // nothing from this job may outlive it
      for (const s of Object.values(rec.sinks)) { try { s.end(); } catch { /* ignore */ } }
      job.stdoutBytes = rec.sinks.stdout.bytes; job.stderrBytes = rec.sinks.stderr.bytes;
      job.truncated = { stdout: rec.sinks.stdout.truncated, stderr: rec.sinks.stderr.truncated };
      this.live.delete(job.jobId);
    }
    this.locks.delete(job.workspaceRoot);
    job.status = status; job.phase = 'Finished'; job.exitCode = exitCode; job.signal = signal;
    job.finishedAt = Date.now(); job.durationMs = job.startedAt ? job.finishedAt - job.startedAt : 0; job.error = error;
    if (error === null && status === 'failed') job.error = { code: 'failed', message: 'The job failed.' };
    if (status === 'failed' && /could not read (username|password)|authentication failed|permission denied \(publickey\)|terminal prompts disabled/i.test(this.tail(job, 'stderr'))) job.error = { code: 'credentials_needed', message: 'The command needs credentials that the runner does not have. Nothing was typed for it.' };
    this.save(job);
    this.emit('job.completed', job);
    this.resolveWaiters(job);
    this.schedule();
    this.cleanup();
  }

  // ---- reading, cancelling, waiting ---------------------------------------------------------------------------
  get(id) { const j = this.jobs.get(id); return j ? this.pub(j) : null; }
  list(limit = 50) { return [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, Math.min(Math.max(limit, 1), 200)).map((j) => this.pub(j)); }
  tail(job, stream, bytes = 2000) {
    try {
      const f = this.file(job.jobId, stream + '.log');
      const size = fs.statSync(f).size;
      const fd = fs.openSync(f, 'r');
      try { const len = Math.min(size, bytes); const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, size - len); return buf.toString('utf8'); } finally { fs.closeSync(fd); }
    } catch { return ''; }
  }
  output(id, stream, offset = 0, limit = 64 * 1024) {
    if (!this.jobs.has(id) || !['stdout', 'stderr'].includes(stream)) return null;
    try {
      const f = this.file(id, stream + '.log');
      const size = fs.statSync(f).size;
      const start = Math.min(Math.max(Math.floor(offset), 0), size);
      const len = Math.min(Math.max(Math.floor(limit), 1), 256 * 1024, size - start);
      const fd = fs.openSync(f, 'r');
      try { const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, start); return { data: buf.toString('utf8'), offset: start, nextOffset: start + len, size, done: start + len >= size && FINAL.has(this.jobs.get(id).status) }; } finally { fs.closeSync(fd); }
    } catch { return { data: '', offset: 0, nextOffset: 0, size: 0, done: true }; }
  }
  cancel(id) {
    const job = this.jobs.get(id);
    if (!job) return { status: 404, body: { ok: false, code: 'not_found', error: 'No such job.' } };
    if (FINAL.has(job.status)) return { status: 409, body: { ok: false, code: 'already_finished', error: 'The job already finished.', status: job.status } };
    job.cancelRequested = true;
    if (job.status === 'queued') { this.finishQueued(job, 'cancelled', null); return { status: 200, body: { ok: true, status: 'cancelled' } }; }
    this.save(job);
    this.terminate(job);
    return { status: 202, body: { ok: true, status: 'cancelling' } };
  }
  /** Resolves when the job reaches a final state (or the timeout passes). */
  waitFor(id, ms) {
    const job = this.jobs.get(id);
    if (!job || FINAL.has(job.status)) return Promise.resolve(job ? this.pub(job) : null);
    return new Promise((resolve) => {
      const t = setTimeout(() => { done(); resolve(this.pub(job)); }, ms);
      const done = () => { clearTimeout(t); const a = this.waiters.get(id) || []; this.waiters.set(id, a.filter((f) => f !== cb)); };
      const cb = (j) => { done(); resolve(this.pub(j)); };
      this.waiters.set(id, [...(this.waiters.get(id) || []), cb]);
    });
  }
  resolveWaiters(job) { for (const cb of this.waiters.get(job.jobId) || []) cb(job); this.waiters.delete(job.jobId); }
  active() { return [...this.live.keys()]; }

  /** Stop everything cleanly: no new jobs, TERM then KILL the running groups, records say 'interrupted'. */
  async shutdown(waitMs = this.limits.killGraceMs + 3000) {
    this.closing = true;
    for (const id of this.live.keys()) { const rec = this.live.get(id); rec.reason = 'shutdown'; this.terminate(this.jobs.get(id)); }
    const until = Date.now() + waitMs;
    while (this.live.size && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
    for (const id of [...this.live.keys()]) { const j = this.jobs.get(id); this.killGroup(j, 'SIGKILL'); this.finish(j, 'interrupted', { error: { code: 'runner_shutdown', message: 'The runner was stopped while this job was running.' } }); }
  }

  // ---- housekeeping --------------------------------------------------------------------------------------------
  /** Delete old finished jobs. A result is kept until the cloud acknowledged it (when callbacks are on), up to a hard age limit. */
  cleanup(now = Date.now()) {
    const finished = [...this.jobs.values()].filter((j) => FINAL.has(j.status)).sort((a, b) => b.finishedAt - a.finishedAt);
    finished.forEach((j, i) => {
      const age = now - j.finishedAt;
      const ackOk = !this.callbacksEnabled || j.ackedAt || age > this.limits.hardKeepMs;
      if (ackOk && (i >= this.limits.keepJobs || age > this.limits.keepMs)) {
        try { fs.rmSync(path.join(this.dir, j.jobId), { recursive: true, force: true }); } catch { /* ignore */ }
        this.jobs.delete(j.jobId);
        if (j.idempotencyKey) this.byKey.delete(j.idempotencyKey);
      }
    });
  }
  markAcked(jobId) { const j = this.jobs.get(jobId); if (j && !j.ackedAt) { j.ackedAt = Date.now(); try { this.save(j); } catch { /* ignore */ } } }
}
