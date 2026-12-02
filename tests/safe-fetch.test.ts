import { describe, expect, it, vi } from 'vitest';
import { hostnameIsLocal, safeFetchText, validateDestination } from '@/lib/safe-fetch';

const okLookup = async () => [{ address: '93.184.216.34', family: 4 }];

describe('validateDestination', () => {
  it('blocks non-https, credentials and local hosts', async () => {
    expect((await validateDestination('http://example.com')).ok).toBe(false);
    expect((await validateDestination('https://user:pass@example.com')).ok).toBe(false);
    expect((await validateDestination('https://localhost/x')).ok).toBe(false);
    expect((await validateDestination('https://metadata.google.internal/computeMetadata')).ok).toBe(false);
    expect((await validateDestination('https://169.254.169.254/latest/meta-data')).ok).toBe(false);
    expect((await validateDestination('https://10.1.2.3/')).ok).toBe(false);
  });

  it('allows public https destinations', async () => {
    const r = await validateDestination('https://example.com/page', { lookupImpl: okLookup as never });
    expect(r.ok).toBe(true);
  });

  it('blocks hosts that resolve to private addresses (DNS rebinding defense)', async () => {
    const evilLookup = async () => [{ address: '192.168.0.10', family: 4 }];
    const r = await validateDestination('https://evil.example.com/', { lookupImpl: evilLookup as never });
    expect(r.ok).toBe(false);
  });
});

describe('hostnameIsLocal', () => {
  it('matches common internal suffixes', () => {
    expect(hostnameIsLocal('foo.local')).toBe(true);
    expect(hostnameIsLocal('svc.cluster.local')).toBe(true);
    expect(hostnameIsLocal('example.com')).toBe(false);
  });
});

function jsonResponse(body: string, status = 200, headers: Record<string, string> = { 'content-type': 'text/plain' }) {
  return new Response(body, { status, headers });
}

describe('safeFetchText', () => {
  it('returns text for a simple public page', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse('hello world'));
    const r = await safeFetchText('https://example.com/a', { fetchImpl: fetchImpl as never, lookupImpl: okLookup as never });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).toBe('hello world');
  });

  it('blocks redirects to private destinations', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/x', 'content-type': 'text/plain' } }));
    const r = await safeFetchText('https://example.com/redirect', { fetchImpl: fetchImpl as never, lookupImpl: okLookup as never });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('blocked-redirect');
  });

  it('enforces the response size limit', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse('x'.repeat(100)));
    const r = await safeFetchText('https://example.com/big', { fetchImpl: fetchImpl as never, lookupImpl: okLookup as never, maxBytes: 10 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('too-large');
  });

  it('rejects disallowed content types', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse('binary', 200, { 'content-type': 'application/octet-stream' }));
    const r = await safeFetchText('https://example.com/bin', { fetchImpl: fetchImpl as never, lookupImpl: okLookup as never });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('content-type');
  });

  it('rejects an initial destination that fails validation without fetching', async () => {
    const fetchImpl = vi.fn();
    const r = await safeFetchText('http://example.com/', { fetchImpl: fetchImpl as never });
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
