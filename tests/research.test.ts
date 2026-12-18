// T36: search providers, caching, health, page reading. No network needed. Run: pnpm test
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseSearxng, parseWikipedia, resetSearchState, runSearch, type SearchProvider } from '@/lib/research/search';
import { extractPage, readPage } from '@/lib/research/reader';

beforeEach(() => resetSearchState());
const hit = (t: string) => ({ title: t, url: 'https://example.com/' + t, snippet: t + ' snippet' });
const prov = (id: string, fn: () => Promise<{ answer?: string; hits: ReturnType<typeof hit>[] }>, configured = true): SearchProvider & { calls: number } => {
  const p = { id, name: id.toUpperCase(), calls: 0, configured: () => configured, search: async () => { p.calls++; return fn(); } };
  return p;
};

test('first working provider answers and is named', async () => {
  const a = prov('a', async () => ({ hits: [hit('x')] })); const b = prov('b', async () => ({ hits: [hit('y')] }));
  const r = await runSearch('hello world', 5, [a, b]);
  assert.equal(r.ok, true); assert.equal(r.provider, 'A'); assert.equal(b.calls, 0);
});
test('a failing provider is skipped, the next one answers, and the failure is remembered for a while', async () => {
  const a = prov('a', async () => { throw new Error('boom 500'); }); const b = prov('b', async () => ({ hits: [hit('y')] }));
  const r1 = await runSearch('first question', 5, [a, b]);
  assert.equal(r1.provider, 'B'); assert.equal(a.calls, 1);
  const r2 = await runSearch('second question', 5, [a, b]);
  assert.equal(r2.provider, 'B'); assert.equal(a.calls, 1, 'A is paused, not asked again');
  assert.ok(r2.tried.some((t) => t.includes('paused')));
});
test('empty results fall through to the next provider', async () => {
  const a = prov('a', async () => ({ hits: [] })); const b = prov('b', async () => ({ hits: [hit('z')] }));
  assert.equal((await runSearch('rare words', 5, [a, b])).provider, 'B');
});
test('unconfigured providers are never called', async () => {
  const a = prov('a', async () => ({ hits: [hit('x')] }), false); const b = prov('b', async () => ({ hits: [hit('y')] }));
  await runSearch('anything', 5, [a, b]); assert.equal(a.calls, 0);
});
test('same question again is served from the cache (saves free quota)', async () => {
  const a = prov('a', async () => ({ hits: [hit('x')] }));
  await runSearch('Cache Me', 5, [a]); const r = await runSearch('cache me', 5, [a]);
  assert.equal(a.calls, 1); assert.equal(r.cached, true);
});
test('all providers failing is reported honestly, with no invented results', async () => {
  const a = prov('a', async () => { throw new Error('quota'); }); const b = prov('b', async () => { throw new Error('down'); });
  const r = await runSearch('news today', 5, [a, b]);
  assert.equal(r.ok, false); assert.equal(r.hits.length, 0); assert.match(r.error ?? '', /unavailable/i); assert.match(r.error ?? '', /Do not answer as if you had checked/);
});
test('no provider set up at all is explained', async () => {
  const r = await runSearch('x y z', 5, [prov('a', async () => ({ hits: [] }), false)]);
  assert.equal(r.ok, false); assert.match(r.error ?? '', /no search provider/i);
});
test('Wikipedia and SearXNG answers are parsed', () => {
  const w = parseWikipedia(JSON.stringify({ query: { search: [{ title: 'Nikola Tesla', snippet: 'Serbian-American <span class="searchmatch">inventor</span> &amp; engineer', timestamp: '2026-01-01T00:00:00Z' }] } }), 5);
  assert.deepEqual(w[0], { title: 'Nikola Tesla', url: 'https://en.wikipedia.org/wiki/Nikola_Tesla', snippet: 'Serbian-American inventor & engineer', date: '2026-01-01T00:00:00Z' });
  const s = parseSearxng(JSON.stringify({ results: [{ title: 'A', url: 'https://a.test', content: 'c', publishedDate: '2026-02-02' }, { title: 'no url' }] }), 5);
  assert.equal(s.length, 1); assert.equal(s[0].date, '2026-02-02');
});
test('page text extraction drops scripts, nav and forms and finds title and date', () => {
  const x = extractPage('<html><head><title> My &amp; Page </title><meta property="article:published_time" content="2026-03-03"></head><body><nav>MENU</nav><script>evil()</script><article><h1>Head</h1><p>First para.</p><p>Second&nbsp;para.</p></article><form>login</form><footer>foot</footer></body></html>');
  assert.equal(x.title, 'My & Page'); assert.equal(x.date, '2026-03-03');
  assert.ok(x.text.includes('First para.') && x.text.includes('Second para.'));
  assert.ok(!/MENU|evil|login|foot/.test(x.text));
});
const res = (o: object) => ({ ok: true, status: 200, url: 'https://news.example.com/a', contentType: 'text/html', text: '', truncated: false, ...o });
test('reader: Jina text is used first', async () => {
  const f = (async (u: string) => (u.startsWith('https://r.jina.ai/') ? res({ text: 'Title: Hello\nPublished Time: 2026-04-04\n\n' + 'body '.repeat(30) }) : (() => { throw new Error('direct must not be called'); })())) as never;
  const r = await readPage('https://news.example.com/a', 12000, f);
  assert.equal(r.ok, true); assert.equal(r.via, 'jina'); assert.equal(r.title, 'Hello'); assert.equal(r.date, '2026-04-04');
});
test('reader: falls back to a direct read when Jina fails', async () => {
  const f = (async (u: string) => { if (u.startsWith('https://r.jina.ai/')) throw new Error('jina down'); return res({ text: '<title>Direct</title><p>' + 'word '.repeat(30) + '</p>' }); }) as never;
  const r = await readPage('https://news.example.com/a', 12000, f);
  assert.equal(r.ok, true); assert.equal(r.via, 'direct'); assert.equal(r.title, 'Direct');
});
test('reader: a login wall is reported, not bypassed', async () => {
  const f = (async (u: string) => (u.startsWith('https://r.jina.ai/') ? res({ ok: false, status: 403 }) : res({ ok: false, status: 403 }))) as never;
  const r = await readPage('https://paywall.example.com/a', 12000, f);
  assert.equal(r.ok, false); assert.match(r.error ?? '', /login|subscription/i);
});
test('reader: private addresses are refused before any request', async () => {
  let called = false; const f = (async () => { called = true; return res({}); }) as never;
  const r = await readPage('http://169.254.169.254/latest', 12000, f);
  assert.equal(r.ok, false); assert.equal(called, false);
});
test('reader: truncation is flagged', async () => {
  const f = (async () => res({ text: 'x'.repeat(50000) })) as never;
  const r = await readPage('https://news.example.com/a', 1000, f);
  assert.equal(r.truncated, true); assert.equal(r.text.length, 1000);
});
