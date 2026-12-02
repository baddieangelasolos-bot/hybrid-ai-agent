import { isIP } from 'node:net';
import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { readPage } from '@/lib/reader';
import { hostnameIsLocal, validateDestination } from '@/lib/safe-fetch';
import { redactSecrets } from '@/lib/security';

export const runtime = 'nodejs';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';

/**
 * Reader-based browser runtime: opens one approved public https page per call through the
 * shared SSRF policy and returns text plus outgoing links. No headless browser exists on
 * the free tier, so form submission and downloads are not automated - the adapter reports
 * that honestly instead of faking it.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: { url?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  const url = typeof body.url === 'string' ? body.url : '';
  if (!url) return json({ ok: false, code: 'bad-request', message: 'url is required.' }, 400);
  const dest = await validateDestination(url);
  if (!dest.ok) return json({ ok: false, code: 'blocked-url', message: 'Navigation blocked: ' + dest.reason }, 403);
  try {
    const page = await readPage(dest.url.toString());
    if (!page.ok) return json({ ok: false, code: 'read-failed', message: redactSecrets(page.error ?? 'Could not read the page.') }, 502);
    const links = extractLinks(page.content);
    return json({ ok: true, url: page.url, title: page.title, via: page.via, truncated: page.truncated, content: page.content, links: links.slice(0, 30) });
  } catch (e) {
    return json({ ok: false, code: 'read-failed', message: redactSecrets(errMsg(e)) }, 502);
  }
}

const LINK_RE = /https?:\/\/[^\s)>\]"']+/g;

/** Only public https links: local hosts, raw IPs and private address literals are dropped. */
function extractLinks(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(LINK_RE)) {
    const u = m[0].replace(/[.,;]+$/, '');
    if (u.length < 12 || u.length > 400) continue;
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:') continue;
    const host = parsed.hostname.toLowerCase();
    if (!host || hostnameIsLocal(host) || isIP(host.replace(/^\[|\]$/g, ''))) continue;
    out.add(u);
  }
  return [...out];
}
