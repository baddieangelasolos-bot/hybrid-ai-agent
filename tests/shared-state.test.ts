import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../lib/durable/store';
import { pullCooldowns, pushCooldowns } from '../lib/cooldown-sync';
import { cooldownRemaining, markFailure } from '../lib/failover-ledger';
import { MODEL_BY_KEY } from '../lib/models';
import { sharedClear, sharedFailure, sharedThrottled } from '../lib/shared-throttle';

test('a long cooldown is saved and picked up; storage down changes nothing', async () => {
  const [a, b] = Object.keys(MODEL_BY_KEY);
  const db = new MemoryStore();
  markFailure(a, { kind: 'billing', window: null, retryAfterMs: 0, message: 'no credit' } as never);
  await pushCooldowns(db);
  const saved = await db.get('models/cooldowns');
  assert.ok(saved.ok && saved.value && saved.value.value.includes(a));
  await db.put('models/cooldowns', JSON.stringify({ [b]: Date.now() + 3_600_000 }));
  assert.equal(cooldownRemaining(b), 0);
  await pullCooldowns(db);
  assert.ok(cooldownRemaining(b) > 0);
  await pushCooldowns(null);
});
test('login limit is shared, expires, and clears', async () => {
  const db = new MemoryStore();
  for (let i = 0; i < 8; i++) await sharedFailure('1.2.3.4', db, 1000);
  assert.ok(await sharedThrottled('1.2.3.4', db, 2000));
  assert.ok(!(await sharedThrottled('5.6.7.8', db, 2000)));
  assert.ok(!(await sharedThrottled('1.2.3.4', db, 1000 + 11 * 60_000)));
  await sharedClear('1.2.3.4', db);
  assert.ok(!(await sharedThrottled('1.2.3.4', db, 2000)));
  assert.ok(!(await sharedThrottled('1.2.3.4', null)));
});
