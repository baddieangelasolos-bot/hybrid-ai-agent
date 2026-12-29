// Browser Agent (T37), read-only: open a public page, return its text, links and tables. It never clicks, types or signs in.
import { assertPublicUrl, safeFetch } from '../safe-fetch';
import { extractPage } from './reader';

export interface PageLink { text: string; url: string }
export interface BrowsePage { ok: true; url: string; title: string; text: string; links: PageLink[]; tables: string[][][]; truncated: boolean }
export type BrowseResult = BrowsePage | { ok: false; error: string };

const clean = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const noScripts = (html: string) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, ' ');

/** Public https/http links only, resolved against the page, each listed once. */
export function extractLinks(html: string, base: string, max = 80): PageLink[] {
  const out: PageLink[] = [];
  const seen = new Set<string>();
  for (const m of noScripts(html).matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: string;
    try {
      const u = new URL(m[1].replace(/&amp;/g, '&'), base);
      u.hash = '';
      url = assertPublicUrl(u.toString(), true).toString();
    } catch {
      continue;
    }
    const text = clean(m[2]).slice(0, 100);
    if (!text || seen.has(url)) continue;
    seen.add(url);
    out.push({ text, url });
    if (out.length >= max) break;
  }
  return out;
}

export function extractTables(html: string, max = 3, maxRows = 30): string[][][] {
  const out: string[][][] = [];
  for (const t of noScripts(html).matchAll(/<table\b[\s\S]*?<\/table>/gi)) {
    const rows = [...t[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)]
      .slice(0, maxRows)
      .map((r) => [...r[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].slice(0, 8).map((c) => clean(c[1]).slice(0, 120)))
      .filter((r) => r.length);
    if (rows.length > 1) out.push(rows);
    if (out.length >= max) break;
  }
  return out;
}

export async function browse(rawUrl: string, fetcher: typeof safeFetch = safeFetch): Promise<BrowseResult> {
  const fail = (error: string): BrowseResult => ({ ok: false, error });
  let url: string;
  try {
    url = assertPublicUrl(/^[a-z]+:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl, true).toString();
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'This address is not allowed.');
  }
  try {
    const r = await fetcher(url, { headers: { 'User-Agent': 'EDITH-Reader/1.0 (personal assistant)', Accept: 'text/html,text/plain;q=0.9' }, timeoutMs: 15000, maxBytes: 600_000, maxRedirects: 3, allowHttp: true });
    if ([401, 402, 403].includes(r.status)) return fail('This page needs a login or a subscription. EDITH does not get around that.');
    if (!r.ok) return fail('The page answered with an error (' + r.status + ').');
    const plain = r.contentType.startsWith('text/plain');
    const x = plain ? { title: undefined, text: r.text.trim() } : extractPage(r.text);
    return { ok: true, url: r.url, title: x.title ?? new URL(r.url).hostname, text: x.text.slice(0, 20000), links: plain ? [] : extractLinks(r.text, r.url), tables: plain ? [] : extractTables(r.text), truncated: x.text.length > 20000 || r.truncated };
  } catch (e) {
    return fail(/content type/i.test(e instanceof Error ? e.message : '') ? 'This link is a file, not a web page.' : 'The page could not be reached.');
  }
}
