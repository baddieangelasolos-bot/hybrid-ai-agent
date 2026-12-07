import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isPrivateIp,
  assertSafeWebhookUrl,
  redactSecrets,
  validatePath,
  isProtectedPath,
  maskValue,
} from './security';

// Type for safeFetch (not implemented yet)
interface SafeFetchOptions extends RequestInit {
  maxSize?: number;
  allowedHosts?: string[];
  timeout?: number;
}
interface SafeFetchResponse extends Response {}
const safeFetch = async (url: string, options?: SafeFetchOptions): Promise<SafeFetchResponse> => {
  throw new Error('not implemented');
};

describe('security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('isPrivateIp', () => {
    it('returns true for IPv4 private ranges', () => {
      expect(isPrivateIp('10.0.0.1')).toBe(true);
      expect(isPrivateIp('192.168.1.1')).toBe(true);
      expect(isPrivateIp('172.16.0.1')).toBe(true);
      expect(isPrivateIp('172.31.255.255')).toBe(true);
      expect(isPrivateIp('127.0.0.1')).toBe(true);
      expect(isPrivateIp('169.254.1.1')).toBe(true);
      expect(isPrivateIp('100.64.0.1')).toBe(true);
      expect(isPrivateIp('100.127.255.255')).toBe(true);
      expect(isPrivateIp('192.0.0.1')).toBe(true);
      expect(isPrivateIp('224.0.0.1')).toBe(true);
    });

    it('returns true for IPv6 private ranges', () => {
      expect(isPrivateIp('::1')).toBe(true);
      expect(isPrivateIp('::')).toBe(true);
      expect(isPrivateIp('fc00::1')).toBe(true);
      expect(isPrivateIp('fd00::1')).toBe(true);
      expect(isPrivateIp('fe80::1')).toBe(true);
    });

    it('returns false for public IPs', () => {
      expect(isPrivateIp('8.8.8.8')).toBe(false);
      expect(isPrivateIp('1.1.1.1')).toBe(false);
      expect(isPrivateIp('2001:4860:4860::8888')).toBe(false);
      expect(isPrivateIp('13.107.21.200')).toBe(false);
    });

    it('handles IPv4-mapped IPv6 addresses', () => {
      expect(isPrivateIp('::ffff:10.0.0.1')).toBe(true);
      expect(isPrivateIp('::ffff:8.8.8.8')).toBe(false);
      expect(isPrivateIp('::ffff:192.168.1.1')).toBe(true);
      expect(isPrivateIp('::ffff:127.0.0.1')).toBe(true);
    });

    it('returns true for invalid/unparsable IPs (fail-safe)', () => {
      expect(isPrivateIp('not-an-ip')).toBe(true);
      expect(isPrivateIp('')).toBe(true);
    });
  });

  describe('assertSafeWebhookUrl', () => {
    it('rejects HTTP URLs', async () => {
      await expect(assertSafeWebhookUrl('http://example.com')).rejects.toThrow('https');
    });

    it('rejects localhost', async () => {
      await expect(assertSafeWebhookUrl('https://localhost')).rejects.toThrow('not public');
    });

    it('rejects .local domains', async () => {
      await expect(assertSafeWebhookUrl('https://host.local')).rejects.toThrow('not public');
    });

    it('rejects .internal domains', async () => {
      await expect(assertSafeWebhookUrl('https://host.internal')).rejects.toThrow('not public');
    });

    it('rejects private IPs', async () => {
      await expect(assertSafeWebhookUrl('https://10.0.0.1')).rejects.toThrow('private');
    });

    it('rejects URLs with credentials', async () => {
      await expect(assertSafeWebhookUrl('https://user:pass@example.com')).rejects.toThrow('credentials');
    });

    it('rejects invalid URLs', async () => {
      await expect(assertSafeWebhookUrl('not-a-url')).rejects.toThrow('valid URL');
    });

    it.skip('accepts valid public HTTPS URLs with mocked DNS', async () => {
      // Requires DNS mocking - skip for now
    });

    it.skip('rejects hostnames resolving to private IPs with mocked DNS', async () => {
      // Requires DNS mocking - skip for now
    });

    it.skip('rejects unresolvable hostnames with mocked DNS', async () => {
      // Requires DNS mocking - skip for now
    });
  });

  describe('safeFetch', () => {
    it.skip('rejects HTTP URLs - not implemented yet', async () => {
      await expect(safeFetch('http://example.com')).rejects.toThrow('HTTPS');
    });

    it.skip('rejects localhost - not implemented yet', async () => {
      await expect(safeFetch('https://localhost')).rejects.toThrow('not public');
    });

    it.skip('rejects .local domains - not implemented yet', async () => {
      await expect(safeFetch('https://host.local')).rejects.toThrow('not public');
    });

    it.skip('rejects private IPs - not implemented yet', async () => {
      await expect(safeFetch('https://10.0.0.1')).rejects.toThrow('private');
    });

    it.skip('rejects URLs with credentials - not implemented yet', async () => {
      await expect(safeFetch('https://user:pass@example.com')).rejects.toThrow('credentials');
    });

    it.skip('rejects invalid URLs - not implemented yet', async () => {
      await expect(safeFetch('not-a-url')).rejects.toThrow('Invalid URL');
    });

    it.skip('enforces timeout - not implemented yet', async () => {});

    it.skip('enforces maxSize via Content-Length - not implemented yet', async () => {});

    it.skip('allows valid requests with allowedHosts - not implemented yet', async () => {});

    it.skip('rejects hosts not in allowlist - not implemented yet', async () => {});

    it.skip('validates redirect targets - not implemented yet', async () => {});
  });

  describe('redactSecrets', () => {
    beforeEach(() => {
      process.env.GROQ_API_KEY = 'gsk_abc123def456ghi789';
      process.env.GEMINI_API_KEY = 'AIzaSyABC123DEF456GHI789JKL';
      process.env.GITHUB_TOKEN = 'ghp_abc123def456ghi789jkl';
      process.env.OPENROUTER_API_KEY = 'sk-or-v1_abc123def456';
      process.env.TAVILY_API_KEY = 'tvly-abc123def456';
    });

    afterEach(() => {
      delete process.env.GROQ_API_KEY;
      delete process.env.GEMINI_API_KEY;
      delete process.env.GITHUB_TOKEN;
      delete process.env.OPENROUTER_API_KEY;
      delete process.env.TAVILY_API_KEY;
    });

    it('redacts Groq API keys', () => {
      const text = 'Error: gsk_abc123def456ghi789 invalid';
      expect(redactSecrets(text)).toContain('[redacted]');
      expect(redactSecrets(text)).not.toContain('gsk_abc123def456ghi789');
    });

    it('redacts Google AI keys', () => {
      const text = 'Error: AIzaSyABC123DEF456GHI789JKL invalid';
      expect(redactSecrets(text)).toContain('[redacted]');
    });

    it('redacts GitHub tokens', () => {
      const text = 'Token: ghp_abc123def456ghi789jkl';
      expect(redactSecrets(text)).toContain('[redacted]');
    });

    it('redacts OpenRouter keys', () => {
      const text = 'Key: sk-or-v1_abc123def456';
      expect(redactSecrets(text)).toContain('[redacted]');
    });

    it('redacts Tavily keys', () => {
      const text = 'Key: tvly-abc123def456';
      expect(redactSecrets(text)).toContain('[redacted]');
    });

    it('redacts Bearer tokens', () => {
      const text = 'Authorization: Bearer abc123def456ghi789';
      expect(redactSecrets(text)).toContain('[redacted]');
    });
  });

  describe('validatePath', () => {
    it('accepts valid paths', () => {
      expect(validatePath('src/file.ts').ok).toBe(true);
      expect(validatePath('lib/utils/test.ts').ok).toBe(true);
      expect(validatePath('a.b-c_d@e(f)g[h]i').ok).toBe(true);
    });

    it('rejects empty paths', () => {
      expect(validatePath('').ok).toBe(false);
    });

    it('rejects paths with ..', () => {
      expect(validatePath('src/../file.ts').ok).toBe(false);
    });

    it('rejects absolute paths', () => {
      expect(validatePath('/etc/passwd').ok).toBe(false);
    });

    it('rejects paths starting with .git', () => {
      expect(validatePath('.git/config').ok).toBe(false);
    });

    it('rejects node_modules paths', () => {
      expect(validatePath('node_modules/pkg/index.js').ok).toBe(false);
    });

    it('rejects .env files (except .env.example)', () => {
      expect(validatePath('.env').ok).toBe(false);
      expect(validatePath('.env.local').ok).toBe(false);
      expect(validatePath('.env.example').ok).toBe(true);
    });
  });

  describe('isProtectedPath', () => {
    it('returns true for protected files', () => {
      expect(isProtectedPath('lib/auth.ts')).toBe(true);
      expect(isProtectedPath('lib/security.ts')).toBe(true);
      expect(isProtectedPath('app/api/auth/route.ts')).toBe(true);
    });

    it('returns true for protected prefixes', () => {
      expect(isProtectedPath('app/api/oauth/callback.ts')).toBe(true);
      expect(isProtectedPath('.github/workflows/ci.yml')).toBe(true);
    });

    it('returns false for non-protected paths', () => {
      expect(isProtectedPath('lib/failover.ts')).toBe(false);
      expect(isProtectedPath('app/page.tsx')).toBe(false);
    });
  });

  describe('maskValue', () => {
    it('masks short values fully', () => {
      expect(maskValue('abc')).toBe('***');
      expect(maskValue('12345678')).toBe('********');
    });

    it('masks long values partially', () => {
      expect(maskValue('abcdefghijklmnop')).toBe('abc**********nop');
    });
  });
});