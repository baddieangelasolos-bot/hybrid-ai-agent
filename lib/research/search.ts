import { safeFetch } from '../safe-fetch';
import { redactSecrets } from '../security';

// T36: web SEARCH is its own thing (page READING lives in reader.ts). Several providers behind one interface, tried in order.
// Free/optional: Tavily (key), SearXNG (your own or a public instance), Wikipedia (no key, encyclopedia only).

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
  date?: string;
}

export interface SearchProvider {
  id: string;
  name: string;
  configured(): boolean;
  search(query: string, max: number): Promise<{ answer?: string; hits: SearchHit[] }>;
}

export interface SearchResult {
  ok: boolean;
  provider?: string;
  answer?: string;
  hits: SearchHit[];
  error?: string;
  tried: string[];
  cached?: boolean;
}

const UA = 'EDITH-Research/1.0 (personal assistant; contact via repo baddieangelasolos-bot/hybrid-ai-agent)';
const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#039;|&#39;/g, "'");

export const tavily: SearchProvider = {
  id: 'tavily',
  name: 'Tavily',
  configured: () => !!process.env.TAVILY_API_KEY,
  async search(query, max) {
    const r = await safeFetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.TAVILY_API_KEY },
      body: JSON.stringify({ query, max_results: max, include_answer: true }),
      timeoutMs: 15000,
      maxBytes: 400_000,
      maxRedirects: 0,
    });
    if (!r.ok) throw new Error('Tavily ' + r.status + ': ' + redactSecrets(r.text).slice(0, 160));
    const d = JSON.parse(r.text) as { answer?: string; results?: Array<{ title: string; url: string; content: string; published_date?: string }> };
    return { answer: d.answer ?? '', hits: (d.results ?? []).map((x) => ({ title: clip(x.title, 160), url: x.url, snippet: clip(x.content, 500), date: x.published_date })) };
  },
};

export function parseSearxng(text: string, max: number): SearchHit[] {
  const d = JSON.parse(text) as { results?: Array<{ title?: string; url?: string; content?: string; publishedDate?: string }> };
  return (d.results ?? []).filter((x) => x.url && x.title).slice(0, max).map((x) => ({ title: clip(x.title, 160), url: String(x.url), snippet: clip(x.content, 500), date: x.publishedDate }));
}

/** SearXNG: your own instance (best) or a public one that allows JSON. Set SEARXNG_URL, for example https://search.example.com */
export const searxng: SearchProvider = {
  id: 'searxng',
  name: 'SearXNG',
  configured: () => !!process.env.SEARXNG_URL?.trim(),
  async search(query, max) {
    const base = process.env.SEARXNG_URL!.trim().replace(/\/+$/, '');
    const r = await safeFetch(base + '/search?format=json&safesearch=1&q=' + encodeURIComponent(query), { headers: { Accept: 'application/json', 'User-Agent': UA }, timeoutMs: 15000, maxBytes: 400_000, maxRedirects: 1, contentTypes: ['application/json'] });
    if (!r.ok) throw new Error('SearXNG ' + r.status + (r.status === 403 ? ' (this instance does not allow JSON; use your own)' : ''));
    return { hits: parseSearxng(r.text, max) };
  },
};

export function parseWikipedia(text: string, max: number): SearchHit[] {
  const d = JSON.parse(text) as { query?: { search?: Array<{ title: string; snippet: string; timestamp?: string }> } };
  return (d.query?.search ?? []).slice(0, max).map((x) => ({
    title: clip(x.title, 160),
    url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')),
    snippet: clip(stripTags(x.snippet), 400),
    date: x.timestamp,
  }));
}

/** No key, free. Encyclopedia articles only, so it is the last resort for facts, not for news. */
export const wikipedia: SearchProvider = {
  id: 'wikipedia',
  name: 'Wikipedia',
  configured: () => true,
  async search(query, max) {
    const r = await safeFetch('https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=' + max + '&srsearch=' + encodeURIComponent(query), { headers: { 'User-Agent': UA, Accept: 'application/json' }, timeoutMs: 12000, maxBytes: 300_000, maxRedirects: 1, contentTypes: ['application/json'] });
    if (!r.ok) throw new Error('Wikipedia ' + r.status);
    return { hits: parseWikipedia(r.text, max) };
  },
};

export const DEFAULT_PROVIDERS: SearchProvider[] = [tavily, searxng, wikipedia];

// --- health, cache and pacing -------------------------------------------------------------------------------------
const COOLDOWN_MS = 5 * 60_000;
const CACHE_TTL_MS = 10 * 60_000;
const MIN_GAP_MS = 400;
const failedUntil = new Map<string, number>();
const lastCall = new Map<string, number>();
const cache = new Map<string, { at: number; value: SearchResult }>();

export function resetSearchState() {
  failedUntil.clear();
  lastCall.clear();
  cache.clear();
}

/**
 * Tries each configured provider in order. A failing provider is skipped for 5 minutes. Answers are cached 10 minutes and providers are paced,
 * so repeated questions do not burn free quotas. If every provider fails it says so plainly; it never invents results.
 */
export async function runSearch(query: string, max = 5, providers: SearchProvider[] = DEFAULT_PROVIDERS): Promise<SearchResult> {
  const q = query.trim();
  const ck = max + '|' + q.toLowerCase() + '|' + providers.map((p) => p.id).join(',');
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { ...hit.value, cached: true };
  const tried: string[] = [];
  const errors: string[] = [];
  let emptyFrom: string | undefined;
  for (const p of providers) {
    if (!p.configured()) continue;
    if ((failedUntil.get(p.id) ?? 0) > Date.now()) {
      tried.push(p.id + ' (paused after an error)');
      continue;
    }
    const gap = MIN_GAP_MS - (Date.now() - (lastCall.get(p.id) ?? 0));
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
    lastCall.set(p.id, Date.now());
    tried.push(p.id);
    try {
      const r = await p.search(q, max);
      if (r.hits.length === 0 && !r.answer) {
        emptyFrom ??= p.name;
        continue;
      }
      const value: SearchResult = { ok: true, provider: p.name, answer: r.answer || undefined, hits: r.hits, tried };
      cache.set(ck, { at: Date.now(), value });
      return value;
    } catch (e) {
      failedUntil.set(p.id, Date.now() + COOLDOWN_MS);
      errors.push(p.name + ': ' + redactSecrets(e instanceof Error ? e.message : 'failed').slice(0, 120));
    }
  }
  if (emptyFrom && errors.length === 0) return { ok: true, provider: emptyFrom, hits: [], tried, error: undefined };
  return { ok: false, hits: [], tried, error: 'Live research is unavailable right now' + (errors.length ? ' (' + errors.join('; ') + ')' : ' (no search provider is set up)') + '. Do not answer as if you had checked live sources; say so.' };
}
