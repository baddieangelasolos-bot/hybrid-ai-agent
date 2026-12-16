// T12: safe-fetch. Run: pnpm test  (the last 3 tests call raw.githubusercontent.com and need internet)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicUrl, guardedLookup, resolveRedirect, safeFetch, UnsafeUrlError } from '@/lib/safe-fetch';

test('assertPublicUrl refuses unsafe URLs', () => {
  const bad = [
    'http://example.com/', 'https://user:pw@example.com/', 'https://localhost/', 'https://app.localhost/', 'https://127.0.0.1/', 'https://10.1.2.3/',
    'https://192.168.1.1/', 'https://172.16.0.1/', 'https://169.254.169.254/latest/meta-data', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/',
    'https://metadata.google.internal/', 'https://printer.local/', 'ftp://example.com/', 'not a url', 'https://100.64.0.1/',
  ];
  for (const u of bad) assert.throws(() => assertPublicUrl(u), UnsafeUrlError, u);
  assert.equal(assertPublicUrl('https://example.com/a?b=1').hostname, 'example.com');
  assert.equal(assertPublicUrl('http://example.com/', true).protocol, 'http:');
  assert.throws(() => assertPublicUrl('http://127.0.0.1:3000/', true), UnsafeUrlError);
});

test('redirect hops are checked like new requests', () => {
  const base = new URL('https://example.com/a/b');
  assert.equal(resolveRedirect(base, '/c').toString(), 'https://example.com/c');
  assert.throws(() => resolveRedirect(base, 'http://example.com/x'), /https to http/);
  assert.throws(() => resolveRedirect(base, 'https://127.0.0.1/admin'), UnsafeUrlError);
  assert.throws(() => resolveRedirect(base, 'https://169.254.169.254/'), UnsafeUrlError);
});

test('connection-time lookup blocks DNS rebinding (public name that resolves to a private address)', async () => {
  const fake = (addr: string) => ((h: string, o: unknown, cb: (...a: unknown[]) => void) => cb(null, [{ address: addr, family: 4 }])) as never;
  const run = (addr: string, all: boolean) => new Promise<{ err: unknown; res: unknown }>((resolve) => (guardedLookup(fake(addr)) as unknown as (h: string, o: unknown, cb: (e: unknown, r: unknown) => void) => void)('rebind.test', { all }, (err, res) => resolve({ err, res })));
  assert.ok((await run('127.0.0.1', true)).err instanceof UnsafeUrlError);
  assert.ok((await run('169.254.169.254', false)).err instanceof UnsafeUrlError);
  assert.ok((await run('10.0.0.5', true)).err instanceof UnsafeUrlError);
  assert.equal((await run('93.184.216.34', true)).err, null);
  await assert.rejects(() => safeFetch('https://rebind.test/', {}, guardedLookup(fake('127.0.0.1'))), UnsafeUrlError);
});

test('safeFetch never reaches a local server', async () => {
  const { createServer } = await import('node:http');
  let hit = false;
  const srv = createServer((_q, r) => { hit = true; r.end('secret'); });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  const port = (srv.address() as { port: number }).port;
  await assert.rejects(() => safeFetch('http://127.0.0.1:' + port + '/', { allowHttp: true }), UnsafeUrlError);
  await assert.rejects(() => safeFetch('http://localhost:' + port + '/', { allowHttp: true }), UnsafeUrlError);
  srv.close();
  assert.equal(hit, false);
});

test('a real public https call works (needs internet)', async () => {
  const r = await safeFetch('https://raw.githubusercontent.com/baddieangelasolos-bot/hybrid-ai-agent/main/package.json', { headers: { 'User-Agent': 'edith-test' } });
  assert.equal(r.ok, true); assert.ok(r.text.length > 5); assert.equal(r.truncated, false);
});
test('size limit truncates (needs internet)', async () => {
  const r = await safeFetch('https://raw.githubusercontent.com/baddieangelasolos-bot/hybrid-ai-agent/main/package.json', { headers: { 'User-Agent': 'edith-test' }, maxBytes: 5 });
  assert.equal(r.truncated, true); assert.ok(r.text.length <= 5);
});
test('content-type allow list is enforced (needs internet)', async () => {
  await assert.rejects(() => safeFetch('https://raw.githubusercontent.com/baddieangelasolos-bot/hybrid-ai-agent/main/package.json', { headers: { 'User-Agent': 'edith-test' }, contentTypes: ['application/json'] }), /content type/i);
});
