import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearFailures, clientIp, isThrottled, MAX_FAILS_THRESHOLD, recordFailure, rateLimitMode, setRateLimitStore } from '@/lib/auth';

beforeEach(() => {
  delete process.env.VERCEL;
  delete process.env.TRUST_PROXY_HEADERS;
  setRateLimitStore(null);
});

afterEach(async () => {
  await clearFailures('1.2.3.4');
  await clearFailures('9.9.9.9');
});

describe('login throttling', () => {
  it('opens the throttle after the failure threshold and resets after the window', async () => {
    for (let i = 0; i < MAX_FAILS_THRESHOLD; i++) await recordFailure('1.2.3.4');
    expect(await isThrottled('1.2.3.4')).toBe(true);
    await clearFailures('1.2.3.4');
    expect(await isThrottled('1.2.3.4')).toBe(false);
  });

  it('uses the shared store when one is configured and degrades gracefully when it fails', async () => {
    const backing = new Map<string, { count: number; first: number }>();
    setRateLimitStore({
      get: async (k) => backing.get(k) ?? null,
      set: async (k, v) => {
        backing.set(k, v);
      },
      delete: async (k) => {
        backing.delete(k);
      },
    });
    expect(rateLimitMode()).toBe('shared');
    await recordFailure('9.9.9.9');
    expect(backing.get('9.9.9.9')?.count).toBe(1);
    setRateLimitStore({
      get: async () => {
        throw new Error('down');
      },
      set: async () => {
        throw new Error('down');
      },
      delete: async () => undefined,
    });
    expect(await isThrottled('9.9.9.9')).toBe(false);
  });
});

describe('clientIp', () => {
  const req = (headers: Record<string, string>) => new Request('https://x.test/api/auth', { headers });

  it('ignores client-supplied forwarded headers on untrusted hosts', () => {
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6' }))).toBe('unknown');
  });

  it('trusts the platform proxy on Vercel', () => {
    process.env.VERCEL = '1';
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 10.0.0.1' }))).toBe('6.6.6.6');
  });

  it('trusts forwarded headers only when explicitly enabled for self-hosting', () => {
    process.env.TRUST_PROXY_HEADERS = '1';
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6' }))).toBe('6.6.6.6');
  });
});
