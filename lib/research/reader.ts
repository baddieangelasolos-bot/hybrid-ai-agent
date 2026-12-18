import { assertPublicUrl, safeFetch } from '../safe-fetch';

// T36: PAGE READING (not search). Jina Reader first (clean text), then a direct fetch. Never tries to get around logins or paywalls.

export interface PageResult {
  ok: boolean;
  via?: 'jina' | 'direct';
  url: string;
  title?: string;
  date?: string;
  text: string;
  truncated: boolean;
  error?: string;
}

const UA = 'EDITH-Reader/1.0 (personal assistant)';
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#0?39;/g, "'").replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)));

/** Title, date and readable text from an HTML page. Scripts, styles, navigation and forms are dropped. */
export function extractPage(html: string): { title?: string; date?: string; text: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const date =
    html.match(/<meta[^>]+(?:property|name)=["'](?:article:published_time|datePublished|date|pubdate)["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<time[^>]+datetime=["']([^"']+)["']/i)?.[1];
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  const text = decode(body).replace(/[ \t\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').replace(/ ?\n ?/g, '\n').trim();
  return { title: title ? decode(title).replace(/\s+/g, ' ').trim().slice(0, 200) : undefined, date, text };
}

const LOGIN_WALL = 'This page needs a login or a subscription. EDITH does not get around logins, paywalls or CAPTCHAs, so it cannot read it.';

type Fetcher = typeof safeFetch;

export async function readPage(rawUrl: string, maxChars = 12000, fetcher: Fetcher = safeFetch): Promise<PageResult> {
  const fail = (url: string, error: string): PageResult => ({ ok: false, url, text: '', truncated: false, error });
  let u: URL;
  try {
    u = assertPublicUrl(rawUrl, true);
  } catch (e) {
    return fail(rawUrl, e instanceof Error ? e.message : 'Not allowed.');
  }
  const url = u.toString();
  // 1) Jina Reader: clean text (the page is fetched by Jina, never by us).
  try {
    const j = await fetcher('https://r.jina.ai/' + url, { headers: { Accept: 'text/plain' }, timeoutMs: 25000, maxBytes: 400_000, maxRedirects: 2 });
    if (j.ok && j.text.trim().length > 40) {
      const t = j.text.match(/^Title:\s*(.+)$/m)?.[1];
      const d = j.text.match(/^Published Time:\s*(.+)$/m)?.[1];
      return { ok: true, via: 'jina', url, title: t?.slice(0, 200), date: d, text: j.text.slice(0, maxChars), truncated: j.text.length > maxChars || j.truncated };
    }
    if ([401, 402, 403].includes(j.status)) {
      // Jina is blocked or the page is gated: try once ourselves, but a real gate stays a gate.
    }
  } catch {
    /* fall through to the direct read */
  }
  // 2) Direct fetch of the page itself (public https only, size and time limited).
  try {
    const r = await fetcher(url, { headers: { 'User-Agent': UA, Accept: 'text/html,text/plain;q=0.9' }, timeoutMs: 15000, maxBytes: 600_000, maxRedirects: 3, allowHttp: true, contentTypes: ['text/html', 'application/xhtml+xml', 'text/plain'] });
    if ([401, 402, 403].includes(r.status)) return fail(url, LOGIN_WALL);
    if (!r.ok) return fail(url, 'The page answered with an error (' + r.status + ').');
    const x = r.contentType.startsWith('text/plain') ? { text: r.text.trim(), title: undefined, date: undefined } : extractPage(r.text);
    if (x.text.length < 40) return fail(url, 'The page has no readable text (it may need JavaScript or a login).');
    return { ok: true, via: 'direct', url: r.url, title: x.title, date: x.date, text: x.text.slice(0, maxChars), truncated: x.text.length > maxChars || r.truncated };
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return fail(url, /content type/i.test(m) ? 'This link is not a web page (it is a file or media).' : 'The page could not be reached right now.');
  }
}
