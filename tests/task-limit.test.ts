import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../lib/durable/store';
import { createTask, MAX_OPEN_TASKS } from '../lib/tasks/api';

const runner = { status: async () => ({ ok: true, value: { deviceId: 'dev1', workspaces: ['/w'] } }) };
const deps = { db: new MemoryStore(), runner } as unknown as Parameters<typeof createTask>[0];
const body = (n: number) => ({ command: 'ls', idempotencyKey: 'key-number-' + n, conversationId: 'c1', actionSummary: 'list', commandClasses: ['read'], executionMode: 'plan' });

test('open phone tasks are limited, and repeating an earlier request still works', async () => {
  for (let n = 0; n < MAX_OPEN_TASKS; n++) assert.equal((await createTask(deps, body(n))).status, 200);
  assert.equal((await createTask(deps, body(99))).status, 429);
  assert.equal((await createTask(deps, body(0))).status, 200);
});
