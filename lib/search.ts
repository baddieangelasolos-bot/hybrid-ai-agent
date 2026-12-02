/**
 * Search and page reading are separate capabilities. This module only does search;
 * page reading lives in the safe-fetch/reader paths. Providers are tried in order and
 * every failure is reported honestly - a reader service is never treated as a search
 * engine, and missing results are never invented.
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchOutcome {
  ok: boolean;
  provider: string;
  results: SearchResult[];
  answer?: string;
  error?: string;
}

export interface SearchProviderAdapter {
  id: string;
  label: string;
  available(): boolean;
  search(query: string, maxResults: number, signal?: AbortSignal): Promise<SearchOutcome>;
}

/* --------------------------------- Tavily --------------------------------- */

const tavily: SearchProviderAdapter = {
  id: 'tavily',
  label: 'Tavily',
  available: () => Boolean(process.env.TAVILY_API_KEY?.trim()),
  async search(query, maxResults) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.TAVILY_API_KEY },
        body: JSON.stringify({ query, max_results: maxResults, include_answer: true }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, provider: 'tavily', results: [], error: 'Tavily ' + res.status + ': ' + text.slice(0, 200) };
      const data = JSON.parse(text) as { answer?: string; results?: { title: string; url: string; content: string }[] };
      return {
        ok: true,
        provider: 'tavily',
        answer: data.answer ?? undefined,
        results: (data.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 500) })),
      };
    } catch (e) {
      return { ok: false, provider: 'tavily', results: [], error: e instanceof Error ? e.message : 'Tavily failed.' };
    }
  },
};

/* -------------------------------- SearXNG --------------------------------- */

const searxng: SearchProviderAdapter = {
  id: 'searxng',
  label: 'SearXNG (self-hosted)',
  available: () => Boolean(process.env.SEARXNG_URL?.trim()),
  async search(query, maxResults) {
    const base = process.env.SEARXNG_URL!.replace(/\/+$/, '');
    try {
      const res = await fetch(base + '/search?format=json&q=' + encodeURIComponent(query), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return { ok: false, provider: 'searxng', results: [], error: 'SearXNG ' + res.status };
      const data = (await res.json()) as { results?: { title: string; url: string; content?: string }[] };
      return {
        ok: true,
        provider: 'searxng',
        results: (data.results ?? []).slice(0, maxResults).map((r) => ({ title: r.title, url: r.url, snippet: (r.content ?? '').slice(0, 500) })),
      };
    } catch (e) {
      return { ok: false, provider: 'searxng', results: [], error: e instanceof Error ? e.message : 'SearXNG failed.' };
    }
  },
};

/* ------------------------------- DuckDuckGo -------------------------------- */

const DDG_RESULT = /<a[^>]+class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="result-link"|<\/body>|$)/g;
const DDG_SNIPPET = /class="result-snippet">([\s\S]*?)<\/td>/;

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Keyless, free DuckDuckGo HTML endpoint. Light single request per search, no CAPTCHA bypass. */
const duckduckgo: SearchProviderAdapter = {
  id: 'duckduckgo',
  label: 'DuckDuckGo',
  available: () => true,
  async search(query, maxResults) {
    try {
      const res = await fetch('https://lite.duckduckgo.com/lite/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Mozilla/5.0 (compatible; EDITHAgent/1.0)' },
        body: 'q=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return { ok: false, provider: 'duckduckgo', results: [], error: 'DuckDuckGo returned ' + res.status + '.' };
      const html = await res.text();
      if (html.includes('anomaly') || html.includes('challenge')) {
        return { ok: false, provider: 'duckduckgo', results: [], error: 'DuckDuckGo asked for a human check; search is unavailable right now.' };
      }
      const results: SearchResult[] = [];
      for (const m of html.matchAll(DDG_RESULT)) {
        const url = stripTags(m[1]);
        const title = stripTags(m[2] ?? '');
        if (!url.startsWith('http') || !title) continue;
        const rawSnippet = DDG_SNIPPET.exec(m[3] ?? '')?.[1] ?? '';
        results.push({ title, url, snippet: stripTags(rawSnippet).slice(0, 400) });
        if (results.length >= maxResults) break;
      }
      if (results.length === 0) return { ok: false, provider: 'duckduckgo', results: [], error: 'DuckDuckGo returned no parsable results.' };
      return { ok: true, provider: 'duckduckgo', results };
    } catch (e) {
      return { ok: false, provider: 'duckduckgo', results: [], error: e instanceof Error ? e.message : 'DuckDuckGo failed.' };
    }
  },
};

export const SEARCH_PROVIDERS: SearchProviderAdapter[] = [tavily, searxng, duckduckgo];

/** Tries every eligible free search provider in order; reports failure when all fail. */
export async function searchWeb(query: string, maxResults = 5): Promise<SearchOutcome> {
  const errors: string[] = [];
  for (const p of SEARCH_PROVIDERS) {
    if (!p.available()) continue;
    const out = await p.search(query, maxResults);
    if (out.ok && out.results.length > 0) return out;
    if (out.error) errors.push(p.label + ': ' + out.error);
  }
  return { ok: false, provider: 'none', results: [], error: errors.length > 0 ? errors.join(' | ') : 'No search provider is configured or reachable.' };
}
