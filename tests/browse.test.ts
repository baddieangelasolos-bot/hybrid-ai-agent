import test from 'node:test';
import assert from 'node:assert/strict';
import { browse, extractLinks, extractTables } from '../lib/research/browse';
import type { safeFetch } from '../lib/safe-fetch';

test('links are resolved, deduplicated and private targets dropped', () => {
  const html = '<a href="/a#x">One</a><a href="/a">Again</a><a href="http://127.0.0.1/x">Local</a><a href="javascript:alert(1)">JS</a><script><a href="/s">S</a></script>';
  assert.deepEqual(extractLinks(html, 'https://example.com/p'), [{ text: 'One', url: 'https://example.com/a' }]);
});

test('tables become rows', () => {
  assert.deepEqual(extractTables('<table><tr><th>A</th></tr><tr><td><b>1</b></td></tr></table>'), [[['A'], ['1']]]);
});

test('private addresses are refused before any request', async () => {
  let called = false;
  const fetcher = (async () => { called = true; throw new Error('no'); }) as unknown as typeof safeFetch;
  for (const u of ['http://localhost/x', 'http://169.254.169.254/', 'file:///etc/passwd']) assert.equal((await browse(u, fetcher)).ok, false);
  assert.equal(called, false);
});
