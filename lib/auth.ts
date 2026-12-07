import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { json, requestOrigin } from './http';

const COOKIE_NAME = 'hya_session';
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 8;
const FAILURE_TTL = 10 * 60; // 10 minutes in seconds

// In-memory fallback for local development
const memoryFailures = new Map<string, { count: number; first: number }>();

// Vercel KV client (only loaded if VERCEL_KV_URL is set)
let kv: { 
  get: (key: string) => Promise<string | null>; 
  set: (key: string, value: string, options?: Record<string, unknown>) => Promise<unknown>; 
  del: (key: string) => Promise<unknown>;
} | null = null;

async function getKv() {
  if (!kv && process.env.VERCEL_KV_URL) {
    try {
      const { kv: vercelKv } = await import('@vercel/kv');
      kv = vercelKv;
    } catch {
      // @vercel/kv not available, use in-memory fallback
    }
  }
  return kv;
}

function failureKey(ip: string): string {
  return `auth:failures:${ip}`;
}

async function getFailureEntry(ip: string): Promise<{ count: number; first: number } | null> {
  const client = await getKv();
  if (client) {
    const data = await client.get(failureKey(ip));
    return data ? JSON.parse(data) : null;
  }
  // Fallback to in-memory
  const entry = memoryFailures.get(ip);
  if (!entry) return null;
  if (Date.now() - entry.first > WINDOW_MS) {
    memoryFailures.delete(ip);
    return null;
  }
  return entry;
}

async function setFailureEntry(ip: string, entry: { count: number; first: number }): Promise<void> {
  const client = await getKv();
  if (client) {
    await client.set(failureKey(ip), JSON.stringify(entry), { ex: FAILURE_TTL });
  } else {
    memoryFailures.set(ip, entry);
  }
}

async function deleteFailureEntry(ip: string): Promise<void> {
  const client = await getKv();
  if (client) {
    await client.del(failureKey(ip));
  } else {
    memoryFailures.delete(ip);
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

export function passwordConfigured(): boolean {
  const p = process.env.APP_PASSWORD;
  return typeof p === 'string' && p.length >= 8;
}

export function verifyPassword(candidate: string): boolean {
  const p = process.env.APP_PASSWORD;
  if (typeof p !== 'string' || p.length < 8) return false;
  return safeEqual(candidate, p);
}

export function sessionToken(): string {
  return createHmac('sha256', process.env.APP_PASSWORD ?? '').update('hybrid-ai-agent:session:v1').digest('hex');
}

export function signValue(value: string): string {
  return createHmac('sha256', process.env.APP_PASSWORD ?? '').update('hybrid-ai-agent:sign:v1:' + value).digest('hex');
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export async function isThrottled(ip: string): Promise<boolean> {
  const entry = await getFailureEntry(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) {
    await deleteFailureEntry(ip);
    return false;
  }
  return entry.count >= MAX_FAILS;
}

export async function recordFailure(ip: string): Promise<void> {
  const now = Date.now();
  const entry = await getFailureEntry(ip);
  if (!entry || now - entry.first > WINDOW_MS) {
    await setFailureEntry(ip, { count: 1, first: now });
  } else {
    await setFailureEntry(ip, { count: entry.count + 1, first: entry.first });
  }
}

export async function clearFailures(ip: string): Promise<void> {
  await deleteFailureEntry(ip);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

export function isAuthed(req: Request): boolean {
  if (!passwordConfigured()) return false;
  const cookie = parseCookies(req.headers.get('cookie'))[COOKIE_NAME];
  if (cookie && safeEqual(cookie, sessionToken())) return true;
  const header = req.headers.get('x-app-password');
  return header !== null && verifyPassword(header);
}

function originAllowed(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(requestOrigin(req)).host;
  } catch {
    return false;
  }
}

/** Returns an error Response when the request is not allowed, otherwise null. */
export async function requireAuth(req: Request): Promise<Response | null> {
  if (!passwordConfigured()) {
    return json({ ok: false, code: 'not-configured', message: 'APP_PASSWORD is not set (minimum 8 characters).' }, 503);
  }
  if (!originAllowed(req)) {
    return json({ ok: false, code: 'bad-origin', message: 'Cross-origin request blocked.' }, 403);
  }
  
  const ip = clientIp(req);
  if (await isThrottled(ip)) {
    return json({ ok: false, code: 'rate-limited', message: 'Too many failed attempts. Please wait before trying again.' }, 429);
  }
  
  if (!isAuthed(req)) {
    await recordFailure(ip);
    return json({ ok: false, code: 'app-auth', message: 'Not signed in.' }, 401);
  }
  
  // Clear failures on successful auth
  await clearFailures(ip);
  return null;
}

export function sessionCookie(secure: boolean): string {
  return COOKIE_NAME + '=' + sessionToken() + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000' + (secure ? '; Secure' : '');
}

export function clearedCookie(secure: boolean): string {
  return COOKIE_NAME + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + (secure ? '; Secure' : '');
}
