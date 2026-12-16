// saveFactVerified: success only after write + read-back; retries never duplicate. Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveFactVerified, type MemoryIO } from '@/lib/memory';
import type { MemoryFact } from '@/lib/types';

function fakeIO(opts: { failSave?: boolean; dropOnSave?: boolean; throwLoad?: boolean; mode?: 'drive' | 'local' } = {}) {
  let store: MemoryFact[] = [];
  let saves = 0;
  const io: MemoryIO = {
    load: async () => { if (opts.throwLoad) throw new Error('disk gone'); return store.map((f) => ({ ...f })); },
    save: async (facts) => { saves++; if (opts.failSave) return { ok: false, mode: 'local', queued: true }; if (!opts.dropOnSave) store = facts.map((f) => ({ ...f })); return { ok: true, mode: opts.mode ?? 'local', queued: (opts.mode ?? 'local') === 'local' }; },
  };
  return { io, saves: () => saves, store: () => store };
}

test('success: written, read back, reports where it landed', async () => {
  const f = fakeIO({ mode: 'drive' });
  const r = await saveFactVerified({ fact: 'Likes short answers', tag: 'preference' }, f.io);
  assert.equal(r.result.saved, true); assert.equal(r.result.storedOn, 'drive'); assert.equal(r.result.syncPending, false);
  assert.equal(f.store().length, 1); assert.equal(r.facts?.[0].fact, 'Likes short answers');
});
test('local-only write says the Drive sync is pending', async () => {
  const f = fakeIO({ mode: 'local' });
  const r = await saveFactVerified({ fact: 'Uses Termux' }, f.io);
  assert.equal(r.result.saved, true); assert.equal(r.result.storedOn, 'device'); assert.equal(r.result.syncPending, true);
});
test('failed write is reported as not saved', async () => {
  const r = await saveFactVerified({ fact: 'Anything here' }, fakeIO({ failSave: true }).io);
  assert.equal(r.result.saved, false); assert.match(r.result.error ?? '', /did not complete/);
});
test('write that cannot be read back is NOT counted as saved', async () => {
  const r = await saveFactVerified({ fact: 'Ghost fact' }, fakeIO({ dropOnSave: true }).io);
  assert.equal(r.result.saved, false); assert.match(r.result.error ?? '', /read back/);
});
test('storage error is caught, not thrown', async () => {
  const r = await saveFactVerified({ fact: 'Boom fact' }, fakeIO({ throwLoad: true }).io);
  assert.equal(r.result.saved, false); assert.match(r.result.error ?? '', /disk gone/);
});
test('retry with the same id or same text does not duplicate', async () => {
  const f = fakeIO();
  const a = await saveFactVerified({ id: 'x1', fact: 'Name is Sam' }, f.io);
  const b = await saveFactVerified({ id: 'x1', fact: 'Name is Sam' }, f.io);
  const c = await saveFactVerified({ fact: '  name is sam ' }, f.io);
  assert.equal(a.result.saved && b.result.saved && c.result.saved, true);
  assert.equal(f.store().length, 1); assert.equal(f.saves(), 1);
});
test('too short / too long is refused without touching storage', async () => {
  const f = fakeIO();
  assert.equal((await saveFactVerified({ fact: 'hi' }, f.io)).result.saved, false);
  assert.equal((await saveFactVerified({ fact: 'x'.repeat(301) }, f.io)).result.saved, false);
  assert.equal(f.saves(), 0);
});
