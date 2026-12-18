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

import { selectFactsForPrompt, similarity, tokens, looksLikeSecret, WORKING_TTL_MS } from '@/lib/memory';
const F = (id: string, fact: string, tag: string, ts: number, extra: Partial<MemoryFact> = {}): MemoryFact => ({ id, fact, tag, ts, ...extra });

test('almost the same fact is not stored twice', async () => {
  const f = fakeIO();
  await saveFactVerified({ fact: 'The user prefers short answers in Bangla', tag: 'preference' }, f.io);
  const r = await saveFactVerified({ fact: 'User prefers short answers in Bangla.', tag: 'preference' }, f.io);
  assert.equal(r.result.saved, true); assert.equal(r.result.alreadyKnown, true); assert.equal(f.store().length, 1);
});
test('a changed preference replaces the older one and says so; project facts are kept side by side', async () => {
  const f = fakeIO();
  await saveFactVerified({ fact: 'Prefers answers in long detailed English', tag: 'preference' }, f.io);
  const r = await saveFactVerified({ fact: 'Prefers answers in short Bangla', tag: 'preference' }, f.io);
  assert.equal(r.result.saved, true); assert.equal(r.result.replaced, 'Prefers answers in long detailed English');
  assert.deepEqual(f.store().map((x) => x.fact), ['Prefers answers in short Bangla']);
  await saveFactVerified({ fact: 'Project EDITH uses Next.js and Vercel', tag: 'project' }, f.io);
  await saveFactVerified({ fact: 'Project EDITH deploys from the main branch', tag: 'project' }, f.io);
  assert.equal(f.store().length, 3);
});
test('source and category are stored; temporary notes get an expiry and are dropped after it', async () => {
  const f = fakeIO();
  const t0 = 1_000_000_000_000;
  const r = await saveFactVerified({ fact: 'Currently debugging the login page', tag: 'working', ts: t0 }, f.io);
  assert.equal(r.result.expiresInHours, 24);
  const saved = f.store()[0];
  assert.equal(saved.source, 'edith'); assert.equal(saved.expires, t0 + WORKING_TTL_MS);
  await saveFactVerified({ fact: 'Likes dark mode', tag: 'preference', ts: t0 + WORKING_TTL_MS + 5 }, f.io);
  assert.deepEqual(f.store().map((x) => x.fact), ['Likes dark mode'], 'the expired note is cleaned out on the next save');
});
test('secret-looking text is refused in the browser too', async () => {
  const f = fakeIO();
  for (const t of ['my token is ghp_abcdefghijklmnopqrstuvwxyz123456', 'password: hunter2hunter2', 'key sk-abcdefghijklmnopqrstuvwxyz0123456789']) {
    assert.equal(looksLikeSecret(t), true, t);
    assert.equal((await saveFactVerified({ fact: t }, f.io)).result.saved, false);
  }
  assert.equal(f.saves(), 0); assert.equal(looksLikeSecret('Prefers dark mode and short answers'), false);
});
test('similarity and tokens', () => {
  assert.ok(similarity('prefers short answers', 'prefers short answers please') > 0.6);
  assert.ok(similarity('likes tea', 'deploys to vercel') < 0.1);
  assert.deepEqual(tokens('The user wants the Vercel deploy'), ['user', 'vercel', 'deploy']);
});
test('prompt selection: relevant first, preferences kept, expired hidden, capped', () => {
  const now = 2_000_000_000_000; const day = 86_400_000;
  const facts = [
    F('1', 'Prefers short answers in Bangla', 'preference', now - 90 * day),
    F('2', 'EDITH deploys to Vercel from the main branch', 'project', now - 40 * day),
    F('3', 'Cat is named Mishti', 'other', now - 2 * day),
    F('4', 'Debugging the login page today', 'working', now - 1000, { expires: now + 3600_000 }),
    F('5', 'Old temporary note about CSS', 'working', now - 3 * day, { expires: now - 2 * day }),
    ...Array.from({ length: 30 }, (_, i) => F('x' + i, 'Filler fact number ' + i, 'other', now - i * day)),
  ];
  const out = selectFactsForPrompt(facts, 'how do I deploy EDITH to vercel', { now });
  assert.ok(out.length <= 12);
  assert.ok(out.some((l) => l.includes('deploys to Vercel')), 'relevant project fact included');
  assert.ok(out.some((l) => l.includes('short answers in Bangla')), 'long-term preference kept even though old and unrelated');
  assert.ok(!out.some((l) => l.includes('Old temporary')), 'expired note hidden');
  assert.ok(out.join('').length <= 1800);
  assert.ok(out.find((l) => l.includes('deploys to Vercel'))!.startsWith('[project]'));
  assert.equal(selectFactsForPrompt([], 'anything').length, 0);
});
