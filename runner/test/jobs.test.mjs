import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JobManager } from '../src/jobs.mjs';
import { DEVICE, SECRET, alive, approve, setup, until } from './helpers.mjs';

const run = (s, command, over = {}, approval = {}) => s.manager.submit({ command, approval: approve(s.ws, approval), ...over }, over.mode || 'job');
const final = async (s, id) => { await s.manager.waitFor(id, 15000); return s.manager.get(id); };

test('a job is saved before it is accepted, runs, and keeps its output', async () => {
  const s = setup();
  try {
    const r = run(s, 'echo hello && echo oops >&2');
    assert.equal(r.status, 202);
    assert.ok(fs.existsSync(path.join(s.dataDir, 'jobs', r.body.jobId, 'job.json')), 'persisted before the answer');
    const job = await final(s, r.body.jobId);
    assert.equal(job.status, 'succeeded');
    assert.equal(job.exitCode, 0);
    assert.equal(s.manager.output(job.jobId, 'stdout').data, 'hello\n');
    assert.equal(s.manager.output(job.jobId, 'stderr').data, 'oops\n');
    assert.equal(job.stdoutBytes, 6);
    assert.ok(s.events.some((e) => e.type === 'job.started') && s.events.some((e) => e.type === 'job.completed' && e.job.status === 'succeeded'));
    assert.ok(!('approvalFull' in job) && !JSON.stringify(job).includes('"sig"'), 'no signature leaves the runner');
  } finally { s.cleanup(); }
});

test('non-zero exit, missing command and credential prompts are reported honestly', async () => {
  const s = setup();
  try {
    const bad = await final(s, run(s, 'exit 3').body.jobId);
    assert.equal(bad.status, 'failed'); assert.equal(bad.exitCode, 3); assert.equal(bad.error.code, 'nonzero_exit');
    const nf = await final(s, run(s, 'definitely-not-a-command-xyz').body.jobId);
    assert.equal(nf.status, 'failed'); assert.equal(nf.exitCode, 127);
    const cred = await final(s, run(s, 'echo "fatal: could not read Username for github" >&2; exit 128').body.jobId);
    assert.equal(cred.error.code, 'credentials_needed');
  } finally { s.cleanup(); }
});

test('duplicate submit with the same idempotency key runs once; a different command is a conflict', async () => {
  const s = setup();
  try {
    const key = 'idem-key-0001';
    const a = run(s, 'echo x >> count.txt', { idempotencyKey: key });
    const b = run(s, 'echo x >> count.txt', { idempotencyKey: key });
    assert.equal(a.status, 202); assert.equal(b.status, 200);
    assert.equal(b.body.duplicate, true); assert.equal(b.body.jobId, a.body.jobId);
    await final(s, a.body.jobId);
    assert.equal(fs.readFileSync(path.join(s.ws, 'count.txt'), 'utf8'), 'x\n');
    assert.equal(run(s, 'echo different', { idempotencyKey: key }).status, 409);
    assert.equal(run(s, 'echo x', { idempotencyKey: 'bad key!' }).status, 400);
  } finally { s.cleanup(); }
});

test('refused before anything runs: no approval, wrong device, expired, tampered, wrong scope, plan mode, hard block, protected path', async () => {
  const s = setup();
  try {
    const code = (r) => r.body.code;
    assert.equal(code(s.manager.submit({ command: 'ls' }, 'job')), 'approval_missing');
    assert.equal(code(run(s, 'ls', {}, { deviceId: 'dev_other' })), 'approval_wrong_device');
    assert.equal(code(run(s, 'ls', {}, { approvedAt: Date.now() - 5000, expiresAt: Date.now() - 1000 })), 'approval_expired');
    const t = approve(s.ws); t.actionSummary = 'something else';
    assert.equal(code(s.manager.submit({ command: 'ls', approval: t }, 'job')), 'approval_invalid');
    const r = run(s, 'git commit -am x', {}, { commandClasses: ['read'] });
    assert.equal(r.status, 403); assert.equal(r.body.code, 'approval_scope'); assert.deepEqual(r.body.missing, ['git-mutate']);
    assert.equal(run(s, 'echo hi > f', {}, { executionMode: 'plan' }).body.code, 'approval_scope');
    assert.equal(run(s, 'ls', {}, { executionMode: 'plan' }).status, 202);
    assert.equal(run(s, 'rm -rf .git', {}, { commandClasses: ['read', 'build-test', 'filesystem-mutate', 'git-mutate', 'network', 'other'] }).body.code, 'blocked');
    assert.equal(run(s, 'cat ' + path.join(s.dataDir, 'device.json')).body.code, 'protected_path');
    assert.equal(run(s, '').body.code, 'bad_command');
    assert.equal(s.manager.list().filter((j) => j.status !== 'queued' || true).length <= 2, true);
  } finally { s.cleanup(); }
});

test('workspace escape through a symlink is refused, also when the link appears after queueing', async () => {
  const s = setup();
  try {
    const outside = path.join(s.root, 'outside'); fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(s.ws, 'escape'));
    assert.equal(run(s, 'ls', { cwd: 'escape' }).body.code, 'workspace');
    assert.equal(run(s, 'ls', { cwd: '../..' }).body.code, 'workspace');
    // a second job in the same workspace waits; the folder it will use is swapped for a symlink while it waits
    fs.mkdirSync(path.join(s.ws, 'later'));
    const first = run(s, 'sleep 0.4');
    const second = run(s, 'echo ran > marker.txt', { cwd: 'later' });
    assert.equal(second.status, 202);
    fs.rmSync(path.join(s.ws, 'later'), { recursive: true }); fs.symlinkSync(outside, path.join(s.ws, 'later'));
    await final(s, first.body.jobId);
    const j = await final(s, second.body.jobId);
    assert.equal(j.status, 'failed'); assert.equal(j.error.code, 'workspace');
    assert.ok(!fs.existsSync(path.join(outside, 'marker.txt')));
  } finally { s.cleanup(); }
});

test('cancel stops the whole process tree and leaves nothing behind', async () => {
  const s = setup();
  try {
    const r = run(s, 'sleep 300 & echo $! > child.pid; sleep 300');
    const id = r.body.jobId;
    const childPid = Number(await until(() => { try { return fs.readFileSync(path.join(s.ws, 'child.pid'), 'utf8').trim() || null; } catch { return null; } }));
    assert.ok(alive(childPid));
    assert.equal(s.manager.cancel(id).body.status, 'cancelling');
    const job = await final(s, id);
    assert.equal(job.status, 'cancelled');
    await until(() => !alive(childPid), 3000);
    assert.equal(s.manager.cancel(id).status, 409);
    assert.equal(s.manager.cancel('job_doesnotexist').status, 404);
  } finally { s.cleanup(); }
});

test('timeout stops a job that ignores SIGTERM, children included', async () => {
  const s = setup();
  try {
    const r = run(s, 'trap "" TERM; sleep 300 & echo $! > child.pid; while true; do sleep 1; done', { timeoutMs: 1000 });
    const job = await final(s, r.body.jobId);
    assert.equal(job.status, 'timed_out'); assert.equal(job.error.code, 'timeout');
    const pid = Number(fs.readFileSync(path.join(s.ws, 'child.pid'), 'utf8').trim());
    await until(() => !alive(pid), 3000);
  } finally { s.cleanup(); }
});

test('a background grandchild holding the pipes open does not hang the job', async () => {
  const s = setup();
  try {
    const t0 = Date.now();
    const job = await final(s, run(s, 'sleep 60 & echo $! > child.pid; echo done').body.jobId);
    assert.equal(job.status, 'succeeded');
    assert.ok(Date.now() - t0 < 5000);
    await until(() => !alive(Number(fs.readFileSync(path.join(s.ws, 'child.pid'), 'utf8').trim())), 3000);
  } finally { s.cleanup(); }
});

test('output is capped, marked truncated, never cut inside a character, and secrets are redacted', async () => {
  const s = setup({ limits: { maxStreamBytes: 1001, maxCombinedBytes: 5000 } });
  try {
    const job = await final(s, run(s, `node -e "process.stdout.write('é'.repeat(5000))"`).body.jobId);
    assert.equal(job.truncated.stdout, true);
    const text = fs.readFileSync(path.join(s.dataDir, 'jobs', job.jobId, 'stdout.log'), 'utf8');
    assert.ok(!text.includes('\uFFFD'), 'no broken characters');
    assert.ok(text.includes('[output truncated'));
    assert.ok(Buffer.byteLength(text.replace(/\n\[output truncated.*\n$/, '')) <= 1001);
    assert.ok(job.stdoutBytes <= 1001);
    const tok = 'github_pat_11ABCDEFGH0123456789abcdefghijkl';
    const j2 = await final(s, run(s, `echo ${tok}; echo ${SECRET}`).body.jobId);
    const out = s.manager.output(j2.jobId, 'stdout').data;
    assert.ok(!out.includes('github_pat_11') && !out.includes(SECRET));
    assert.ok(!JSON.stringify(s.manager.get(j2.jobId)).includes('github_pat_11'));
  } finally { s.cleanup(); }
});

test('the child gets a clean environment: no runner secret, no inherited tokens', async () => {
  const s = setup();
  process.env.CLI_BRIDGE_SECRET = SECRET; process.env.GITHUB_TOKEN = 'ghp_' + 'a'.repeat(30);
  try {
    const job = await final(s, run(s, 'printenv').body.jobId);
    const env = s.manager.output(job.jobId, 'stdout').data;
    assert.ok(!env.includes('CLI_BRIDGE_SECRET') && !env.includes('GITHUB_TOKEN') && !env.includes('ghp_'));
    assert.match(env, /CI=1/); assert.match(env, /GIT_TERMINAL_PROMPT=0/);
  } finally { delete process.env.CLI_BRIDGE_SECRET; delete process.env.GITHUB_TOKEN; s.cleanup(); }
});

test('jobs in one workspace run one at a time; the concurrency cap and queue limit hold', async () => {
  const s = setup({ limits: { maxConcurrent: 2, maxQueue: 2 } });
  try {
    const a = run(s, 'sleep 0.4'); const b = run(s, 'echo b');
    await until(() => s.manager.get(a.body.jobId).status === 'running');
    assert.equal(s.manager.get(b.body.jobId).status, 'queued');
    const ja = await final(s, a.body.jobId); const jb = await final(s, b.body.jobId);
    assert.ok(jb.startedAt >= ja.finishedAt);
    const base2 = setup({ limits: { maxQueue: 1 } });
    try {
      const w1 = base2.manager.submit({ command: 'sleep 0.6', approval: approve(base2.ws) }, 'job');
      base2.manager.submit({ command: 'echo q1', approval: approve(base2.ws) }, 'job');
      const over = base2.manager.submit({ command: 'echo q2', approval: approve(base2.ws) }, 'job');
      assert.equal(over.status, 429); assert.equal(over.body.code, 'queue_full');
      await final(base2, w1.body.jobId);
    } finally { await base2.manager.shutdown(); base2.cleanup(); }
  } finally { s.cleanup(); }
});

test('crash recovery: running records become interrupted/unknown, queued ones run again or fail if the approval expired', async () => {
  const s = setup();
  try {
    const mk = (id, status, extra = {}) => {
      const dir = path.join(s.dataDir, 'jobs', id); fs.mkdirSync(dir, { recursive: true });
      const approvalFull = extra.approvalFull || approve(s.ws);
      fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ jobId: id, idempotencyKey: extra.key || null, commandHash: 'h', type: 'job', command: extra.command || 'echo recovered', cwd: s.ws, workspaceRoot: s.ws, classes: ['read'], status, phase: 'x', createdAt: Date.now(), startedAt: Date.now(), finishedAt: null, exitCode: null, signal: null, pid: extra.pid ?? null, timeoutMs: 5000, cancelRequested: false, stdoutBytes: 0, stderrBytes: 0, truncated: { stdout: false, stderr: false }, artifacts: [], error: null, deviceId: DEVICE, approval: {}, approvalFull, taskId: 't' }));
      fs.writeFileSync(path.join(dir, 'stdout.log'), ''); fs.writeFileSync(path.join(dir, 'stderr.log'), '');
    };
    mk('job_deadrunning', 'running', { pid: 2147483000 });
    mk('job_aliverunning', 'running', { pid: process.pid, key: 'idem-recover-1' });
    mk('job_queuedgood', 'queued');
    mk('job_queuedexpired', 'queued', { approvalFull: approve(s.ws, { approvedAt: Date.now() - 9000, expiresAt: Date.now() - 1000 }) });
    const m2 = new JobManager({ dataDir: s.dataDir, allowedBase: s.base, deviceId: DEVICE, secret: SECRET, limits: { minFreeDisk: 0, minFreeMem: 0 } });
    m2.recover();
    assert.equal(m2.get('job_deadrunning').status, 'interrupted');
    assert.equal(m2.get('job_aliverunning').status, 'unknown');
    assert.equal(m2.get('job_queuedexpired').status, 'failed');
    assert.equal(m2.get('job_queuedexpired').error.code, 'approval_expired');
    await m2.waitFor('job_queuedgood', 10000);
    assert.equal(m2.get('job_queuedgood').status, 'succeeded');
    assert.equal(m2.output('job_queuedgood', 'stdout').data, 'recovered\n');
    // the idempotency key survives a restart
    const dup = m2.submit({ command: 'echo recovered', idempotencyKey: 'idem-recover-1', approval: approve(s.ws) }, 'job');
    assert.ok(dup.status === 200 || dup.status === 409);
    await m2.shutdown();
  } finally { s.cleanup(); }
});

test('shutdown stops running jobs and records them as interrupted', async () => {
  const s = setup();
  try {
    const r = run(s, 'sleep 300 & echo $! > child.pid; sleep 300');
    await until(() => fs.existsSync(path.join(s.ws, 'child.pid')) && s.manager.get(r.body.jobId).status === 'running');
    const pid = Number(fs.readFileSync(path.join(s.ws, 'child.pid'), 'utf8').trim());
    await s.manager.shutdown();
    assert.equal(s.manager.get(r.body.jobId).status, 'interrupted');
    await until(() => !alive(pid), 3000);
    assert.equal(run(s, 'ls').status, 503);
  } finally { s.cleanup(); }
});

test('cleanup keeps recent results, removes old ones, and keeps unacknowledged results while callbacks are on', async () => {
  const s = setup({ limits: { keepJobs: 1 }, callbacksEnabled: true });
  try {
    const a = await final(s, run(s, 'echo a').body.jobId);
    const b = await final(s, run(s, 'echo b').body.jobId);
    s.manager.cleanup();
    assert.ok(s.manager.get(a.jobId) && s.manager.get(b.jobId), 'unacknowledged results are kept');
    s.manager.markAcked(a.jobId);
    s.manager.cleanup();
    assert.equal(s.manager.get(a.jobId), null);
    assert.ok(s.manager.get(b.jobId));
    assert.ok(!fs.existsSync(path.join(s.dataDir, 'jobs', a.jobId)));
  } finally { s.cleanup(); }
});
