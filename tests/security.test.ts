import { describe, expect, it } from 'vitest';
import { isPrivateIp, redactSecrets, validatePath, validatePushFiles } from '@/lib/security';

describe('validatePath', () => {
  it('accepts normal repo paths', () => {
    expect(validatePath('lib/tools/web.ts').ok).toBe(true);
    expect(validatePath('app/(app)/tasks/page.tsx').ok).toBe(true);
  });

  it('rejects traversal, absolute paths and env files', () => {
    expect(validatePath('../secret').ok).toBe(false);
    expect(validatePath('/etc/passwd').ok).toBe(false);
    expect(validatePath('.env').ok).toBe(false);
    expect(validatePath('.env.local').ok).toBe(false);
    expect(validatePath('.env.example').ok).toBe(true);
  });
});

describe('validatePushFiles', () => {
  it('requires requireAuth in every API route', () => {
    const r = validatePushFiles([{ path: 'app/api/foo/route.ts', action: 'write', content: 'export async function GET() {}' }]);
    expect(r.ok).toBe(false);
  });

  it('blocks protected files and secret reading', () => {
    expect(validatePushFiles([{ path: 'lib/auth.ts', action: 'write', content: 'x' }]).ok).toBe(false);
    expect(validatePushFiles([{ path: 'lib/x.ts', action: 'write', content: 'const p = process.env.APP_PASSWORD;' }]).ok).toBe(false);
  });

  it('rejects deleting core files', () => {
    expect(validatePushFiles([{ path: 'lib/failover.ts', action: 'delete' }]).ok).toBe(false);
  });
});

describe('isPrivateIp', () => {
  it('detects private, loopback and metadata ranges', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.9', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1']) {
      expect(isPrivateIp(ip)).toBe(true);
    }
  });

  it('allows public addresses', () => {
    expect(isPrivateIp('8.8.8.8')).toBe(false);
    expect(isPrivateIp('142.250.183.14')).toBe(false);
  });
});

describe('redactSecrets', () => {
  it('masks known token shapes', () => {
    const out = redactSecrets('key gsk_abcdefghijklmnopqrstuvwxyz123456 and Bearer abcdefghijklmnopqrst');
    expect(out).not.toContain('gsk_abcdefghijklmnopqrstuvwxyz');
    expect(out).toContain('[redacted]');
  });
});
