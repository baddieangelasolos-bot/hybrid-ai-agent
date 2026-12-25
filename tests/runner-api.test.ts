import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../lib/durable/store';
import { signBody } from '../lib/runner/protocol';
import { createTask, decide, handleCallback, type Deps } from '../lib/tasks/api';

const secret = 'k'.repeat(40);
const deps = (): Deps => ({
  db: new MemoryStore(), secret, callbackSecret: secret,
  runner: {
    status: async () => ({ ok: true, value: { deviceId: 'dev_abcdef123', runnerVersion: '1', online: true, busy: false, activeJobIds: [], queued: 0, workspaces: ['/w'] } }),
    submit: async () => ({ ok: true, value: { jobId: 'job_1234567', status: 'queued' } }),
    cancel: async () => ({ ok: true, value: { status: 'cancelled' } }),
  },
});
const input = { idempotencyKey: 'key-00000001', conversationId: 'c1', command: 'ls', actionSummary: 'list', commandClasses: ['read'], executionMode: 'build' };

test('callback needs a valid signature and a matching event id', async () => {
  const d = deps();
  const body = JSON.stringify({ eventId: 'evt_abcdef1', type: 'device.heartbeat', deviceId: 'dev_abcdef123', at: 1, payload: {} });
  const ts = String(Date.now());
  const h = (sig: string, id = 'evt_abcdef1') => new Headers({ 'x-edith-timestamp': ts, 'x-edith-signature': sig, 'x-edith-event-id': id });
  assert.equal((await handleCallback(d, body, h('sha256=bad'))).status, 401);
  assert.equal((await handleCallback(d, body, h(signBody(secret, ts, body), 'evt_other99'))).status, 400);
  assert.equal((await handleCallback(d, body, h(signBody(secret, ts, body)))).status, 200);
});
test('create then approve; bad input and secrets are refused', async () => {
  const d = deps();
  assert.equal((await createTask(d, { ...input, commandClasses: [] })).status, 400);
  assert.equal((await createTask(d, { ...input, command: 'echo github_pat_' + 'A'.repeat(60) })).status, 400);
  const c = await createTask(d, input);
  assert.equal(c.status, 200);
  const id = (c.body.result as { task: { taskId: string } }).task.taskId;
  assert.equal((await decide(d, id, {})).status, 400);
  assert.equal((await decide(d, id, { decision: 'approve' })).status, 200);
  assert.equal((await decide(d, id, { decision: 'approve' })).status, 409);
});
