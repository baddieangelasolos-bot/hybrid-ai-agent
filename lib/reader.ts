import { guardText } from './guard';
import { safeFetchText, validateDestination } from './safe-fetch';
import { redactSecrets } from './security';

export interface ReadOutcome {
  ok: boolean;
  url: string;
  title: string | null;
  publishedAt: string | null;
  content: string;
  truncated: boolean;
  via: string;
  error?: string;
  injectionFlagged?: boolean;
}

const MAX_CONTENT = 12000;

/**
 * Reads one public web page as text. The destination is validated against the shared
 * SSRF policy before any request, Jina is tried first and a direct safe fetch is the
 * fallback. Page text is treated as untrusted data and screened for prompt injection.
 */
export async function readPage(rawUrl: string): Promise<ReadOutcome> {
  const dest = await validateDestination(rawUrl);
  if (!dest.ok) return { ok: false, url: rawUrl, title: null, publishedAt: null, content: '', truncated: false, via: 'none', error: 'Blocked: ' + dest.reason };
  const url = dest.url.toString();

  try {
    const res = await fetch('https://r.jina.ai/' + url, { headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(25000) });
    if (res.ok) {
      const text = await res.text();
      return finish(url, text, 'jina-reader');
    }
  } catch {
    /* fall through to the direct fetch */
  }

  const direct = await safeFetchText(url, { timeoutMs: 25000, maxBytes: 2_000_000 });
  if (!direct.ok) return { ok: false, url, title: null, publishedAt: null, content: '', truncated: false, via: 'none', error: direct.message };
  return finish(direct.finalUrl, direct.text, 'direct-fetch');
}

async function finish(url: string, text: string, via: string): Promise<ReadOutcome> {
  const guard = await guardText(text);
  if (guard.flagged) {
    return { ok: false, url, title: null, publishedAt: null, content: '', truncated: false, via, error: 'Blocked: this page looks like a prompt-injection attempt (Prompt Guard score ' + (guard.score ?? 'high') + '). Its content was not shown.', injectionFlagged: true };
  }
  const titleMatch = text.match(/^Title:\s*(.+)$/m);
  const title = titleMatch ? titleMatch[1].trim().slice(0, 200) : null;
  return {
    ok: true,
    url,
    title,
    publishedAt: extractPublishedAt(text),
    content: redactSecrets(text.slice(0, MAX_CONTENT)),
    truncated: text.length > MAX_CONTENT,
    via,
  };
}

function extractPublishedAt(text: string): string | null {
  const candidates = [
    text.match(/^Published Time:\s*(.+)$/m),
    text.match(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i),
    text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']article:published_time["']/i),
    text.match(/<meta[^>]+name=["'](?:date|pubdate|publish-date|timestamp)["'][^>]+content=["']([^"']+)["']/i),
    text.match(/<time[^>]+datetime=["']([^"']+)["']/i),
  ];
  for (const m of candidates) {
    if (!m) continue;
    const value = m[1].trim();
    if (value && !Number.isNaN(new Date(value).getTime())) return value.slice(0, 60);
  }
  return null;
}
