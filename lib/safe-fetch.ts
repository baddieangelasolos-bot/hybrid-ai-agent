import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';

/**
 * Central SSRF-safe fetch used by every server-side outbound request that carries a
 * user- or model-supplied URL (web reader, browser agent, webhooks). One policy:
 * https-only by default, public destinations only, every redirect revalidated,
 * bounded size and time, explicit content types.
 */

export interface SafeFetchOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  /** Total time budget for the whole request including redirects. */
  timeoutMs?: number;
  /** Maximum bytes of the response body to return. */
  maxBytes?: number;
  /** Allowed destination protocols. Default: https only. */
  protocols?: string[];
  /** Follow up to this many redirects (each one revalidated). Default 3; 0 blocks redirects. */
  maxRedirects?: number;
  /** Allowed response content-type prefixes. Default: text/*, application/json, application/xml. */
  contentTypes?: string[];
  /** Injected fetch for tests. */
  fetchImpl?: typeof fetch;
  /** Injected DNS resolver for tests. */
  lookupImpl?: typeof lookup;
}

export type SafeFetchResult =
  | { ok: true; status: number; finalUrl: string; contentType: string; text: string; truncated: boolean; redirects: number }
  | { ok: false; reason: 'blocked-url' | 'dns' | 'blocked-redirect' | 'timeout' | 'too-large' | 'content-type' | 'http-error' | 'network'; message: string };

const DEFAULT_PROTOCOLS = ['https:'];
const DEFAULT_TYPES = ['text/', 'application/json', 'application/xml', '+xml', 'application/rss'];

function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const p = ip.split('.').map(Number);
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0 && p[2] === 0) return true;
    if (a >= 224) return true;
    return false;
  }
  if (kind === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (/^fe[89ab]/.test(lower)) return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  return true;
}

export function hostnameIsLocal(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal' || h.endsWith('.svc') || h.endsWith('.cluster.local');
}

/** Validates one destination URL against the SSRF policy. Returns a reason when blocked. */
export async function validateDestination(raw: string, opts: Pick<SafeFetchOptions, 'protocols' | 'lookupImpl'> = {}): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'Not a valid URL.' };
  }
  const protocols = opts.protocols ?? DEFAULT_PROTOCOLS;
  if (!protocols.includes(url.protocol)) return { ok: false, reason: 'Protocol ' + url.protocol.replace(':', '') + ' is not allowed.' };
  if (url.username || url.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  if (url.port && !['80', '443', ''].includes(url.port) && url.protocol === 'https:') return { ok: false, reason: 'Non-standard ports are not allowed.' };
  const host = url.hostname.toLowerCase();
  if (!host) return { ok: false, reason: 'URL has no host.' };
  if (hostnameIsLocal(host)) return { ok: false, reason: 'Local hostnames are blocked.' };
  if (isIP(host)) {
    if (isPrivateIp(host)) return { ok: false, reason: 'Private IP addresses are blocked.' };
    return { ok: true, url };
  }
  try {
    const doLookup = opts.lookupImpl ?? lookup;
    const records = await doLookup(host, { all: true });
    if (records.length === 0) return { ok: false, reason: 'Host did not resolve.' };
    for (const r of records) {
      if (isPrivateIp(r.address)) return { ok: false, reason: 'Host resolves to a private address.' };
    }
  } catch {
    return { ok: false, reason: 'DNS lookup failed.' };
  }
  return { ok: true, url };
}

/** SSRF-safe fetch of a text resource with redirects, size, time and content-type limits. */
export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 20000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 3;
  const doFetch = opts.fetchImpl ?? fetch;
  const first = await validateDestination(raw, opts);
  if (!first.ok) return { ok: false, reason: 'blocked-url', message: first.reason };

  let current = first.url;
  let redirects = 0;
  for (;;) {
    let res: Response;
    try {
      res = await doFetch(current, {
        method: opts.method ?? 'GET',
        headers: opts.headers,
        body: opts.body,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.name : 'network';
      return { ok: false, reason: msg === 'TimeoutError' ? 'timeout' : 'network', message: msg === 'TimeoutError' ? 'Request timed out.' : 'Request failed.' };
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { ok: false, reason: 'http-error', message: 'Redirect without a destination (' + res.status + ').' };
      if (redirects >= maxRedirects) return { ok: false, reason: 'blocked-redirect', message: 'Too many redirects.' };
      let next: URL;
      try {
        next = new URL(loc, current);
      } catch {
        return { ok: false, reason: 'blocked-redirect', message: 'Invalid redirect target.' };
      }
      const check = await validateDestination(next.toString(), opts);
      if (!check.ok) return { ok: false, reason: 'blocked-redirect', message: 'Redirect blocked: ' + check.reason };
      current = check.url;
      redirects += 1;
      continue;
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const types = opts.contentTypes ?? DEFAULT_TYPES;
    if (!types.some((t) => contentType.includes(t))) {
      return { ok: false, reason: 'content-type', message: 'Unsupported content type: ' + (contentType || 'unknown') + '.' };
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) return { ok: false, reason: 'too-large', message: 'Response larger than ' + Math.round(maxBytes / 1000) + ' KB.' };
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    if (!res.ok) return { ok: false, reason: 'http-error', message: 'Destination returned HTTP ' + res.status + '.' };
    return {
      ok: true,
      status: res.status,
      finalUrl: current.toString(),
      contentType,
      text,
      truncated: false,
      redirects,
    };
  }
}
