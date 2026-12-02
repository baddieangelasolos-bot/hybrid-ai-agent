import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { Readable } from 'node:stream';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupOptions } from 'node:dns';
import type { RequestOptions } from 'node:https';

/**
 * Central SSRF-safe fetch used by every server-side outbound request that carries a
 * user- or model-supplied URL (web reader, browser agent, webhooks). One policy:
 * https-only by default, public destinations only, every redirect revalidated,
 * the TCP/TLS connection pinned to the DNS-validated address (DNS-rebinding defense),
 * bounded size and time, explicit content types.
 */

export interface SafeFetchOptions {
  method?: 'GET' | 'POST' | 'HEAD';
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
  /** Injected fetch for tests (disables connection pinning). */
  fetchImpl?: typeof fetch;
  /** Injected DNS resolver for tests. */
  lookupImpl?: typeof lookup;
}

export type SafeFetchResult =
  | { ok: true; status: number; finalUrl: string; contentType: string; text: string; truncated: boolean; redirects: number; pinned: boolean }
  | { ok: false; reason: 'blocked-url' | 'dns' | 'blocked-redirect' | 'timeout' | 'too-large' | 'content-type' | 'http-error' | 'network'; message: string };

export type DestinationCheck =
  | { ok: true; url: URL; addresses: string[] }
  | { ok: false; reason: string };

const DEFAULT_PROTOCOLS = ['https:'];
const DEFAULT_TYPES = ['text/', 'application/json', 'application/xml', '+xml', 'application/rss'];
const DEFAULT_PORTS: Record<string, string[]> = { 'https:': ['443', ''], 'http:': ['80', ''] };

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

function stripHost(host: string): string {
  return host.toLowerCase().replace(/^\[/, '').replace(/\]$/, '').replace(/\.$/, '');
}

export function hostnameIsLocal(host: string): boolean {
  const h = stripHost(host);
  return h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal' || h.endsWith('.svc') || h.endsWith('.cluster.local');
}

/** Validates one destination URL against the SSRF policy and returns the DNS-validated addresses. */
export async function validateDestination(raw: string, opts: Pick<SafeFetchOptions, 'protocols' | 'lookupImpl'> = {}): Promise<DestinationCheck> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'Not a valid URL.' };
  }
  const protocols = opts.protocols ?? DEFAULT_PROTOCOLS;
  if (!protocols.includes(url.protocol)) return { ok: false, reason: 'Protocol ' + url.protocol.replace(':', '') + ' is not allowed.' };
  if (url.username || url.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  if (url.port && !(DEFAULT_PORTS[url.protocol] ?? []).includes(url.port)) return { ok: false, reason: 'Non-standard ports are not allowed.' };
  const host = url.hostname.toLowerCase();
  if (!host) return { ok: false, reason: 'URL has no host.' };
  if (hostnameIsLocal(host)) return { ok: false, reason: 'Local hostnames are blocked.' };
  const literal = stripHost(host);
  if (isIP(literal)) {
    if (isPrivateIp(literal)) return { ok: false, reason: 'Private IP addresses are blocked.' };
    return { ok: true, url, addresses: [literal] };
  }
  try {
    const doLookup = opts.lookupImpl ?? lookup;
    const records = await doLookup(host, { all: true });
    if (records.length === 0) return { ok: false, reason: 'Host did not resolve.' };
    const addresses: string[] = [];
    for (const r of records) {
      if (isPrivateIp(r.address)) return { ok: false, reason: 'Host resolves to a private address.' };
      addresses.push(r.address);
    }
    return { ok: true, url, addresses };
  } catch {
    return { ok: false, reason: 'DNS lookup failed.' };
  }
}

type PinnedRequestOptions = {
  method: string;
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
};

function timeoutError(): Error {
  const err = new Error('Request timed out.');
  err.name = 'TimeoutError';
  return err;
}

/**
 * Performs the HTTP request over a socket dialed to the literal validated address.
 * SNI and the Host header still carry the hostname, so TLS verification and virtual
 * hosting work while DNS cannot be re-bound between validation and connection.
 */
function pinnedRequest(url: URL, address: string, opts: PinnedRequestOptions): Promise<Response> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
    const family = isIP(address) === 6 ? 6 : 4;
    const doRequest = isHttps ? httpsRequest : httpRequest;
    const options: RequestOptions = {
      host: address,
      port,
      family,
      method: opts.method,
      path: url.pathname + url.search,
      headers: { ...opts.headers, host: url.host },
      servername: isHttps ? url.hostname : undefined,
      timeout: opts.timeoutMs,
      setHost: false,
      lookup: ((_host: string, lookupOpts: LookupOptions, cb: (err: NodeJS.ErrnoException | null, addr: string, fam: number) => void) => {
        cb(null, address, lookupOpts.family === 6 || lookupOpts.family === 'IPv6' ? 6 : family);
      }) as RequestOptions['lookup'],
    };
    const req = doRequest(options, (res) => {
      const status = res.statusCode ?? 502;
      const headers = new Headers();
      for (const [key, value] of Object.entries(res.headers)) {
        if (typeof value === 'string') headers.set(key, value);
        else if (Array.isArray(value)) headers.set(key, value.join(', '));
      }
      const body = Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>;
      resolve(new Response(body, { status, headers }));
    });
    req.setTimeout(opts.timeoutMs, () => req.destroy(timeoutError()));
    req.on('error', reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

async function dispatch(current: URL, addresses: string[], opts: SafeFetchOptions, timeoutMs: number): Promise<Response> {
  if (!opts.fetchImpl && current.protocol === 'https:' && addresses.length > 0) {
    for (const address of addresses) {
      try {
        return await pinnedRequest(current, address, {
          method: opts.method ?? 'GET',
          headers: opts.headers ?? {},
          body: opts.body,
          timeoutMs,
        });
      } catch {
        continue;
      }
    }
  }
  return (opts.fetchImpl ?? fetch)(current, {
    method: opts.method ?? 'GET',
    headers: opts.headers,
    body: opts.body,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function readBody(res: Response, maxBytes: number): Promise<{ text: string; truncated: boolean } | { reason: 'too-large' | 'network' }> {
  if (!res.body) {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > maxBytes) return { reason: 'too-large' };
    return { text: new TextDecoder('utf-8', { fatal: false }).decode(buf), truncated: false };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let received = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (received > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { reason: 'too-large' };
      }
    }
  } catch {
    return { reason: 'network' };
  }
  text += decoder.decode();
  return { text, truncated: false };
}

/** SSRF-safe fetch of a text resource with pinning, redirects, size, time and content-type limits. */
export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const timeoutMs = opts.timeoutMs ?? 20000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 3;
  const first = await validateDestination(raw, opts);
  if (!first.ok) return { ok: false, reason: 'blocked-url', message: first.reason };

  let current = first.url;
  let addresses = first.addresses;
  let redirects = 0;
  let pinned = false;
  for (;;) {
    let res: Response;
    try {
      res = await dispatch(current, addresses, opts, timeoutMs);
      pinned = !opts.fetchImpl && current.protocol === 'https:' && addresses.length > 0;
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
      addresses = check.addresses;
      redirects += 1;
      continue;
    }

    const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
    const types = opts.contentTypes ?? DEFAULT_TYPES;
    if (!types.some((t) => contentType.includes(t))) {
      return { ok: false, reason: 'content-type', message: 'Unsupported content type: ' + (contentType || 'unknown') + '.' };
    }

    const body = await readBody(res, maxBytes);
    if ('reason' in body) {
      if (body.reason === 'too-large') return { ok: false, reason: 'too-large', message: 'Response larger than ' + Math.round(maxBytes / 1000) + ' KB.' };
      return { ok: false, reason: 'network', message: 'Response stream failed.' };
    }
    if (!res.ok) return { ok: false, reason: 'http-error', message: 'Destination returned HTTP ' + res.status + '.' };
    return {
      ok: true,
      status: res.status,
      finalUrl: current.toString(),
      contentType,
      text: body.text,
      truncated: body.truncated,
      redirects,
      pinned,
    };
  }
}
