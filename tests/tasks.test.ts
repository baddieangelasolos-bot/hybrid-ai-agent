import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../lib/durable/store';
import { TaskStore, type NewTask } from '../lib/tasks/store';
import { approveAndDispatch, applyRunnerEvent, cancelTask, expireIfStale, type RunnerLike } from '../lib/tasks/flow';
import type { RunnerEvent } from '../lib/runner/protocol';

const SECRET = 's'.repeat(40);
const DEV = 'dev_abcdef123';
const base: NewTask = { idempotencyKey: 'key-00000001', userId: 'owner', conversationId: 'c1', deviceId: DEV, workspaceRoot: '/w', executionMode: 'build', command: 'ls', commandClasses: ['read'], actionSummary: 'list files' };
const runner = (over: Partial<RunnerLike> = {}): RunnerLike => ({
  status: async () => ({ ok: true, value: { deviceId: DEV, runnerVersion: '1', online: true, busy: false, activeJobIds: [], queued: 0 } }),
  submit: async () => ({ ok: true, value: { jobId: 'job_1234567', status: 'queued' } }),
  cancel: async () => ({ ok: true, value: { status: 'cancelled' } }),
  ...over,
});
let n = 0;
const ev = (type: string, taskId: string, status = 'succeeded', over: Partial<RunnerEvent> = {}): RunnerEvent => ({ eventId: 'evt_000000' + ++n, type, deviceId: DEV, at: 1, payload: { job: { taskId, jobId: 'job_1234567', status, exitCode: 0 } }, ...over });
async function setup(now?: () => number) {
  const db = new MemoryStore();
  const store = new TaskStore(db, now);
  const c = await store.createTask(base);
  assert.ok(c.ok);
  return { db, store, id: c.value.task.taskId };
}
const state = async (s: TaskStore, id: string) => { const r = await s.getTask(id); assert.ok(r.ok && r.value); return r.value.state; };
const approve = (store: TaskStore, id: string, r = runner()) => approveAndDispatch({ store, runner: r, secret: SECRET }, id, 'owner');

test('same idempotency key returns the same task', async () => {
  const { store, id } = await setup();
  const again = await store.createTask(base);
  assert.ok(again.ok && !again.value.created && again.value.task.taskId === id);
});
test('a compare-and-swap conflict is retried', async () => {
  const { db, store, id } = await setup();
  const real = db.cas.bind(db);
  let first = true;
  db.cas = async (k, v, e) => { if (first) { first = false; return { ok: true, value: { swapped: false, updatedAt: e } }; } return real(k, v, e); };
  assert.ok((await store.transition(id, 'approved')).ok);
});
test('illegal transition is refused', async () => {
  const { store, id } = await setup();
  const r = await store.transition(id, 'running');
  assert.ok(!r.ok && r.code === 'bad_transition');
});
test('approve dispatches once, only while awaiting', async () => {
  const { store, id } = await setup();
  assert.ok((await approve(store, id)).ok);
  assert.equal(await state(store, id), 'dispatched');
  assert.ok(!(await approve(store, id)).ok);
});
test('offline or wrong device keeps the task waiting', async () => {
  const { store, id } = await setup();
  assert.ok(!(await approve(store, id, runner({ status: async () => ({ ok: false, code: 'BRIDGE_OFFLINE', error: 'off' }) }))).ok);
  assert.ok(!(await approve(store, id, runner({ status: async () => ({ ok: true, value: { deviceId: 'dev_other99', runnerVersion: '1', online: true, busy: false, activeJobIds: [], queued: 0 } }) }))).ok);
  assert.equal(await state(store, id), 'awaiting_approval');
});
test('a lost answer on submit is unknown, not failed, and a later result settles it', async () => {
  const { store, id } = await setup();
  assert.ok(!(await approve(store, id, runner({ submit: async () => ({ ok: false, code: 'BRIDGE_OFFLINE', error: 'timeout' }) }))).ok);
  assert.equal(await state(store, id), 'unknown');
  await applyRunnerEvent(store, ev('job.completed', id));
  assert.equal(await state(store, id), 'succeeded');
});
test('a result that arrives before the submit answer is kept', async () => {
  const { store, id } = await setup();
  const r = await approve(store, id, runner({ submit: async () => { await applyRunnerEvent(store, ev('job.completed', id)); return { ok: true, value: { jobId: 'job_1234567', status: 'queued' } }; } }));
  assert.ok(r.ok);
  assert.equal(await state(store, id), 'succeeded');
});
test('duplicate, late and mismatched events change nothing', async () => {
  const { store, id } = await setup();
  await approve(store, id);
  const wrong = await applyRunnerEvent(store, ev('job.completed', id, 'failed', { deviceId: 'dev_other99' }));
  assert.ok(wrong.ok && !wrong.value.applied);
  const done = ev('job.completed', id);
  await applyRunnerEvent(store, done);
  const dup = await applyRunnerEvent(store, done);
  assert.ok(dup.ok && dup.value.note === 'duplicate');
  await applyRunnerEvent(store, ev('job.started', id, 'running'));
  assert.equal(await state(store, id), 'succeeded');
});
test('an event that could not be saved is accepted on redelivery', async () => {
  const { db, store, id } = await setup();
  await approve(store, id);
  const real = db.cas.bind(db);
  db.cas = async () => ({ ok: false, error: 'down' });
  const e = ev('job.completed', id);
  assert.ok(!(await applyRunnerEvent(store, e)).ok);
  db.cas = real;
  await applyRunnerEvent(store, e);
  assert.equal(await state(store, id), 'succeeded');
});
test('approval request expires after 15 minutes', async () => {
  const { store, id } = await setup(() => 0);
  const t = await store.getTask(id);
  assert.ok(t.ok && t.value);
  assert.equal((await expireIfStale(store, t.value, 16 * 60_000)).state, 'expired');
});
test('cancel before and after start', async () => {
  const a = await setup();
  await cancelTask({ store: a.store, runner: runner() }, a.id, 'owner');
  assert.equal(await state(a.store, a.id), 'cancelled');
  const b = await setup();
  await approve(b.store, b.id);
  assert.ok((await cancelTask({ store: b.store, runner: runner() }, b.id, 'owner')).ok);
  assert.equal(await state(b.store, b.id), 'dispatched');
});
test('a server restart mid-run: the task resumes from storage and finishes once, without a second submit', async () => {
  const { db, store, id } = await setup();
  let submits = 0;
  const r = runner({ submit: async () => { submits++; return { ok: true, value: { jobId: 'job_1234567', status: 'queued' } }; } });
  await approve(store, id, r);
  await applyRunnerEvent(store, ev('job.started', id, 'running'));
  const restarted = new TaskStore(db); // nothing carried over in memory
  assert.equal(await state(restarted, id), 'running');
  assert.ok(!(await approve(restarted, id, r)).ok);
  const done = ev('job.completed', id);
  const first = await applyRunnerEvent(restarted, done);
  const again = await applyRunnerEvent(restarted, done);
  assert.ok(first.ok && first.value.applied && again.ok && !again.value.applied);
  assert.equal(await state(restarted, id), 'succeeded');
  assert.equal(submits, 1);
});
