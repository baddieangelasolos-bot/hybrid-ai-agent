import { lookup as dnsLookup } from 'node:dns';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { isPrivateIp } from './security';

/**
 * One safe way to call a URL from the server (T12).
 * - only public addresses: checked before the call AND again at connection time (defeats DNS rebinding)
 * - redirects are followed by hand, at most `maxRedirects`, and every hop is checked again
 * - total timeout, response size limit, optional content-type allow list
 * - never sends credentials found in a URL; https only unless allowHttp is set
 */
export interface SafeFetchOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  allowHttp?: boolean;
  maxRedirects?: number;
  maxBytes?: number;
  timeoutMs?: number;
  /** Lower-case prefixes such as 'text/', 'application/json'. Empty = any. */
  contentTypes?: string[];
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  url: string;
  contentType: string;
  text: string;
  truncated: boolean;
  headers?: Record<string, string | string[] | undefined>;
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

const BLOCKED_HOST = (h: string) => h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal';

/** Syntax + literal-address check. DNS is checked at connection time. */
export function assertPublicUrl(raw: string, allowHttp = false): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError('Not a valid URL.');
  }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) throw new UnsafeUrlError(allowHttp ? 'Only http(s) URLs are allowed.' : 'Only https URLs are allowed.');
  if (url.username || url.password) throw new UnsafeUrlError('URLs with a login inside are not allowed.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOST(host)) throw new UnsafeUrlError('This address is not public.');
  if (isIP(host) && isPrivateIp(host)) throw new UnsafeUrlError('This address is private.');
  return url;
}

/** Next hop of a redirect, checked like a new request. Exported for tests. */
export function resolveRedirect(base: URL, location: string, allowHttp = false): URL {
  let next: URL;
  try {
    next = new URL(location, base);
  } catch {
    throw new UnsafeUrlError('Redirect to an invalid address.');
  }
  if (base.protocol === 'https:' && next.protocol === 'http:') throw new UnsafeUrlError('Redirect from https to http is not allowed.');
  return assertPublicUrl(next.toString(), allowHttp);
}

type LookupFn = typeof dnsLookup;

/** Connection-time check: the address that is really used must be public. */
export function guardedLookup(inner: LookupFn = dnsLookup): LookupFn {
  return ((hostname: string, options: unknown, cb: unknown) => {
    const callback = (typeof options === 'function' ? options : cb) as (...a: unknown[]) => void;
    const opts = (typeof options === 'function' ? {} : options) as { all?: boolean };
    (inner as unknown as (h: string, o: unknown, c: (...a: unknown[]) => void) => void)(hostname, { ...opts, all: true }, (err: unknown, addresses: unknown) => {
      if (err) return callback(err);
      const list = addresses as Array<{ address: string; family: number }>;
      if (!list.length) return callback(new UnsafeUrlError('The host did not resolve.'));
      for (const a of list) if (isPrivateIp(a.address)) return callback(new UnsafeUrlError('The host resolves to a private address.'));
      if (opts.all) return callback(null, list);
      return callback(null, list[0].address, list[0].family);
    });
  }) as LookupFn;
}

function once(url: URL, o: Required<Pick<SafeFetchOptions, 'maxBytes' | 'timeoutMs'>> & SafeFetchOptions, lookup: LookupFn): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(url, { method: o.method ?? 'GET', headers: o.headers, lookup, timeout: o.timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      res.on('data', (c: Buffer) => {
        if (truncated) return;
        size += c.length;
        if (size > o.maxBytes) {
          chunks.push(c.subarray(0, c.length - (size - o.maxBytes)));
          truncated = true;
          res.destroy();
          return;
        }
        chunks.push(c);
      });
      const done = () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString('utf8'), truncated });
      res.on('end', done);
      res.on('close', done);
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Timed out.')));
    req.on('error', reject);
    if (o.body) req.write(o.body);
    req.end();
  });
}

export async function safeFetch(raw: string, opts: SafeFetchOptions = {}, lookup: LookupFn = guardedLookup()): Promise<SafeFetchResult> {
  const o = { maxBytes: 1_000_000, timeoutMs: 20_000, ...opts };
  const maxRedirects = opts.maxRedirects ?? 3;
  const deadline = Date.now() + o.timeoutMs;
  let url = assertPublicUrl(raw, opts.allowHttp);
  for (let hop = 0; ; hop++) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error('Timed out.');
    const r = await once(url, { ...o, timeoutMs: left }, lookup);
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      if (hop >= maxRedirects) throw new UnsafeUrlError('Too many redirects.');
      url = resolveRedirect(url, String(r.headers.location), opts.allowHttp);
      continue;
    }
    const contentType = String(r.headers['content-type'] ?? '').toLowerCase();
    if (o.contentTypes?.length && !o.contentTypes.some((p) => contentType.startsWith(p))) throw new UnsafeUrlError('Unexpected content type: ' + (contentType || 'none') + '.');
    return { ok: r.status >= 200 && r.status < 300, status: r.status, url: url.toString(), contentType, text: r.text, truncated: r.truncated, headers: r.headers };
  }
}
