// T38: image generation runner. Run: pnpm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateImage, resetImageState, type Provider } from '@/lib/image';

beforeEach(() => resetImageState());
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const mk = (id: string, run: Provider['run'], env: string[] = []): Provider & { calls: number } => {
  const p = { id, label: id, model: 'm', env, note: '', calls: 0, run: async (a: string, b: never) => { p.calls++; return run(a, b); } };
  return p as never;
};

test('first working generator returns a real image', async () => {
  const a = mk('a', async () => ({ bytes: PNG, mediaType: 'image/png' }));
  const r = await generateImage('cat', 'square', [a]);
  assert.equal(r.ok, true); assert.ok(r.ok && r.dataUrl.startsWith('data:image/png;base64,'));
});
test('a failing generator is skipped, the next one is used, and the failure is remembered', async () => {
  const a = mk('a', async () => { throw new Error('HTTP 429 quota'); }); const b = mk('b', async () => ({ bytes: PNG, mediaType: 'image/png' }));
  const r1 = await generateImage('cat', 'square', [a, b]);
  assert.equal(r1.ok && r1.provider, 'b'); assert.equal(a.calls, 1);
  const r2 = await generateImage('dog', 'square', [a, b]);
  assert.equal(a.calls, 1, 'paused, not asked again'); assert.ok(r2.attempts.some((x) => x.includes('paused')));
});
test('everything failing says so honestly and gives no image', async () => {
  const a = mk('a', async () => { throw new Error('down'); }, ['IMG_TEST_KEY']);
  process.env.IMG_TEST_KEY = 'x';
  const r = await generateImage('cat', 'square', [a]);
  delete process.env.IMG_TEST_KEY;
  assert.equal(r.ok, false); assert.ok(!r.ok && /failed/i.test(r.error)); assert.ok(!('dataUrl' in r));
});
test('a generator without its key is not even tried', async () => {
  const a = mk('a', async () => ({ bytes: PNG, mediaType: 'image/png' }), ['IMG_MISSING_KEY']);
  const r = await generateImage('cat', 'square', [a]);
  assert.equal(a.calls, 0); assert.equal(r.ok, false);
});
test('too large images are refused', async () => {
  const big = new Uint8Array(3 * 1024 * 1024 + 1); big[0] = 0x89; big[1] = 0x50;
  const r = await generateImage('cat', 'square', [mk('a', async () => ({ bytes: big, mediaType: 'image/png' }))]);
  assert.equal(r.ok, false); assert.ok(r.attempts.some((x) => x.includes('too large')));
});
