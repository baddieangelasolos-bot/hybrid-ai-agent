import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { searchWeb } from '@/lib/search';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  delete process.env.TAVILY_API_KEY;
  delete process.env.SEARXNG_URL;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

const DDG_HTML = `
<html><body>
<a class="result-link" href="https://example.com/a">Example A</a>
<td class="result-snippet">Snippet &amp; A</td>
<a class="result-link" href="https://example.com/b">Example B</a>
<td class="result-snippet">Snippet B</td>
</body></html>`;

describe('searchWeb', () => {
  it('parses DuckDuckGo lite results and decodes entities', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(DDG_HTML, { status: 200 })));
    const out = await searchWeb('next.js app router');
    expect(out.ok).toBe(true);
    expect(out.provider).toBe('duckduckgo');
    expect(out.results).toHaveLength(2);
    expect(out.results[0]).toEqual({ title: 'Example A', url: 'https://example.com/a', snippet: 'Snippet & A' });
  });

  it('caps results at maxResults', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(DDG_HTML, { status: 200 })));
    const out = await searchWeb('q', 1);
    expect(out.ok).toBe(true);
    expect(out.results).toHaveLength(1);
  });

  it('fails honestly when every provider fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('anomaly detected', { status: 403 })));
    const out = await searchWeb('anything');
    expect(out.ok).toBe(false);
    expect(out.provider).toBe('none');
    expect(out.results).toEqual([]);
    expect(out.error).toContain('DuckDuckGo');
  });

  it('fails honestly when the network is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    const out = await searchWeb('anything');
    expect(out.ok).toBe(false);
    expect(out.error).toContain('network down');
  });
});
