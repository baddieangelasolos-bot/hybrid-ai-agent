import test from 'node:test';
import assert from 'node:assert/strict';
import { submitWithRetry } from '../lib/tasks/flow';

const run = async (codes: Array<string | null>) => {
  let calls = 0;
  const r = await submitWithRetry(async () => { const c = codes[calls++]; return c ? { ok: false, code: c } : { ok: true }; }, async () => undefined);
  return [r.ok, calls];
};

test('only unreadable answers are retried, at most three times', async () => {
  assert.deepEqual(await run(['BRIDGE_OFFLINE', null]), [true, 2]);
  assert.deepEqual(await run(['BAD_ANSWER', 'BAD_ANSWER', 'BAD_ANSWER', null]), [false, 3]);
  assert.deepEqual(await run(['RUNNER_REFUSED', null]), [false, 1]);
  assert.deepEqual(await run(['UNAUTHORIZED', null]), [false, 1]);
});
