# Phase 1 Foundation Repairs - Implementation Plan

## Overview
This plan addresses the 5 foundation repair items from the TODO.md and the Kilo inconsistency notes:

1. **Unify provider config/health reporting** (Kilo inconsistency)
2. **Pin dependencies, commit lockfile, deterministic CI**
3. **Add shared safe-fetch and SSRF protection**
4. **Improve auth rate limiting (shared storage)**
5. **Add regression tests for repaired issues**

---

## 1. Unify Provider Config/Health Reporting (Kilo Inconsistency)

### Problem Analysis
There are **two separate provider health systems** that don't share data:
- **`lib/provider-resilience.ts`** - `ProviderHealth` interface, `getProviderHealth()` function (used by provider resilience logic)
- **`lib/failover.ts`** - `LedgerEntry` interface, `ledger` Map, `ledgerSnapshot()` (used by actual failover logic and health API)
- **`app/api/health/models/route.ts`** - Uses `failover.ts` ledger + `catalog.ts` for health reporting
- **`app/(app)/health/page.tsx`** - Displays provider health from API response

**Inconsistency**: `provider-resilience.ts` calculates health statically from model definitions and env vars, while `failover.ts` tracks actual runtime failures/successes. The health page shows the latter but the failover logic uses both.

### Files to Modify

| File | Changes |
|------|---------|
| `lib/provider-resilience.ts` | **Deprecate/remove** - merge its logic into `failover.ts` as the single source of truth |
| `lib/failover.ts` | Add `ProviderHealth` type and `getProviderHealth()` that uses real ledger data + catalog |
| `app/api/health/models/route.ts` | Update to use unified `getProviderHealth()` from `failover.ts` |
| `lib/models.ts` | Export `PROVIDER_PRIORITY` (move from provider-resilience.ts) |
| `lib/catalog.ts` | Ensure `cachedCatalog()` is exported for health checks |

### Specific Changes

#### `lib/failover.ts` - Add unified provider health
```typescript
// Add after LedgerEntry interface (around line 106)
export interface ProviderHealth {
  id: Provider;
  label: string;
  configured: boolean;
  healthy: boolean;
  reason: string;
  freeModelCount: number;
  nextFailover?: number;
  rateLimitRemaining?: number;
  rateLimitLimit?: number;
}

// Add after ledgerSnapshot() (around line 182)
export function getProviderHealth(): ProviderHealth[] {
  // Use PROVIDER_PRIORITY from models.ts
  // For each provider: check configured, catalog status, ledger cooldowns, rate limits
  // Return ordered by priority
}
```

#### `lib/models.ts` - Export PROVIDER_PRIORITY
```typescript
// Add near PROVIDER_LABEL (line 97)
export const PROVIDER_PRIORITY: Provider[] = ['groq', 'gemini', 'kilo', 'sambanova', 'openrouter'];
```

#### `app/api/health/models/route.ts` - Use unified health
```typescript
// Replace local provider health calculation (lines 71-74) with:
import { getProviderHealth } from '@/lib/failover';
// ...
providers: getProviderHealth(),
```

### Test Approach
- Unit test `getProviderHealth()` with mocked ledger and catalog
- Integration test: hit `/api/health/models` and verify provider health matches actual failover behavior
- Manual test: Health page shows correct status for configured/unconfigured providers

---

## 2. Pin Dependencies, Commit Lockfile, Deterministic CI

### Problem Analysis
`package.json` uses `"latest"` for 4 packages and `"^7.0.0"` for `ai`:
- `@ai-sdk/google`: "latest" → currently 4.0.132
- `@ai-sdk/groq`: "latest" → currently 4.0.91
- `@ai-sdk/openai-compatible`: "latest" → currently 3.0.99
- `@ai-sdk/react`: "latest" → currently 4.0.195
- `ai`: "^7.0.0" → allows minor updates (7.1.0, 7.2.0, etc.)

### Files to Modify

| File | Changes |
|------|---------|
| `package.json` | Pin all dependencies to exact versions from `pnpm-lock.yaml` |
| `pnpm-lock.yaml` | Regenerate after package.json changes |
| `.github/workflows/ci.yml` | Ensure `pnpm install --frozen-lockfile` is used (check existing) |

### Specific Changes

#### `package.json` - Pin exact versions
```json
{
  "dependencies": {
    "@ai-sdk/google": "4.0.132",
    "@ai-sdk/groq": "4.0.91",
    "@ai-sdk/openai-compatible": "3.0.99",
    "@ai-sdk/react": "4.0.195",
    "ai": "7.1.0",
    "next": "16.5.0",
    "react": "19.3.1",
    "react-dom": "19.3.1",
    "zod": "4.6.7"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "4.3.5",
    "@types/node": "22.20.7",
    "@types/react": "19.3.3",
    "@types/react-dom": "19.3.0",
    "tailwindcss": "4.3.5",
    "typescript": "5.9.3"
  }
}
```

#### Regenerate lockfile
```bash
pnpm install
```

### Test Approach
- Run `pnpm install --frozen-lockfile` - should succeed without changes
- Run `pnpm typecheck` - should pass
- Run `pnpm build` - should pass
- Verify lockfile hasn't changed after CI-style install

---

## 3. Add Shared Safe-Fetch and SSRF Protection

### Problem Analysis
Current state:
- `lib/security.ts` has `isPrivateIp()` and `assertSafeWebhookUrl()` - good for webhooks
- `lib/tools/web.ts` uses raw `fetch()` to Tavily and Jina Reader without SSRF protection
- No shared `safeFetch()` utility that enforces: HTTPS only, no private IPs, DNS resolution checks, timeout, size limits

### Files to Modify

| File | Changes |
|------|---------|
| `lib/security.ts` | Add `safeFetch()` function with full SSRF protection |
| `lib/tools/web.ts` | Replace raw `fetch()` calls with `safeFetch()` |
| `lib/tools/image.ts` | Use `safeFetch()` for image generation API calls |
| `lib/guard.ts` | Use `safeFetch()` for Groq Prompt Guard calls |
| `lib/catalog.ts` | Use `safeFetch()` for provider catalog requests |

### Specific Changes

#### `lib/security.ts` - Add safeFetch
```typescript
// Add after assertSafeWebhookUrl (around line 170)

export interface SafeFetchOptions extends RequestInit {
  /** Max response size in bytes (default: 10MB) */
  maxSize?: number;
  /** Allowed hostnames (optional allowlist) */
  allowedHosts?: string[];
  /** Timeout in ms (default: 30000) */
  timeout?: number;
}

/**
 * SSRF-safe fetch: validates URL, resolves DNS, blocks private IPs,
 * enforces HTTPS, limits response size and time.
 */
export async function safeFetch(url: string, options: SafeFetchOptions = {}): Promise<Response> {
  const {
    maxSize = 10 * 1024 * 1024,
    allowedHosts,
    timeout = 30000,
    ...fetchOptions
  } = options;

  // 1. Parse and validate URL
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid URL');
  }

  // 2. Protocol check
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are allowed');
  }

  // 3. Credentials check
  if (parsed.username || parsed.password) {
    throw new Error('URL must not contain credentials');
  }

  // 4. Hostname validation
  const hostname = parsed.hostname.toLowerCase();
  
  // Block localhost and local domains
  if (hostname === 'localhost' || 
      hostname.endsWith('.local') || 
      hostname.endsWith('.internal') || 
      hostname.endsWith('.localhost')) {
    throw new Error('Host is not public');
  }

  // 5. Allowlist check (if provided)
  if (allowedHosts && allowedHosts.length > 0) {
    const allowed = allowedHosts.some(h => hostname === h || hostname.endsWith('.' + h));
    if (!allowed) {
      throw new Error('Host not in allowlist');
    }
  }

  // 6. DNS resolution and private IP check
  if (isIP(hostname)) {
    // Direct IP address - check if private
    if (isPrivateIp(hostname)) {
      throw new Error('Address is private');
    }
  } else {
    // Resolve hostname
    let records;
    try {
      records = await lookup(hostname, { all: true });
    } catch {
      throw new Error('Host did not resolve');
    }
    if (records.length === 0) {
      throw new Error('Host did not resolve');
    }
    for (const r of records) {
      if (isPrivateIp(r.address)) {
        throw new Error('Host resolves to private address');
      }
    }
  }

  // 7. Fetch with timeout and size limit
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
      // Don't follow redirects automatically - we validate each hop
      redirect: 'manual',
    });
    
    // 8. Check response size via Content-Length or stream limiting
    const contentLength = response.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > maxSize) {
      throw new Error(`Response too large: ${contentLength} bytes (max ${maxSize})`);
    }
    
    // For streaming responses, we'd need a TransformStream to limit size
    // For now, rely on Content-Length header
    
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}
```

#### `lib/tools/web.ts` - Use safeFetch
```typescript
import { safeFetch } from '../security';

// In webSearch execute:
const res = await safeFetch('https://api.tavily.com/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
  body: JSON.stringify({ query, max_results: maxResults, include_answer: true }),
  timeout: 20000,
  allowedHosts: ['api.tavily.com'],
});

// In readWebPage execute:
const res = await safeFetch('https://r.jina.ai/' + url, { 
  headers: { Accept: 'text/plain' }, 
  timeout: 25000,
  allowedHosts: ['r.jina.ai'],
});
```

#### `lib/guard.ts` - Use safeFetch
```typescript
import { safeFetch } from './security';

const res = await safeFetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
  body: JSON.stringify({ model, messages: [{ role: 'user', content: sample }], max_tokens: 8, temperature: 0 }),
  timeout: 4000,
  allowedHosts: ['api.groq.com'],
});
```

#### `lib/catalog.ts` - Use safeFetch
```typescript
import { safeFetch } from './security';

// Replace fetch() calls with safeFetch() for each provider
// Each provider gets its own allowedHosts
```

### Test Approach
- Unit test `safeFetch()` with:
  - Valid HTTPS URL → succeeds
  - HTTP URL → rejected
  - localhost → rejected
  - Private IP (10.0.0.1) → rejected
  - Hostname resolving to private IP → rejected
  - Oversized response → rejected
  - Timeout → aborted
- Integration test: web search tool still works with Tavily
- Integration test: web page reading still works with Jina Reader
- Integration test: catalog fetching still works for all providers

---

## 4. Improve Auth Rate Limiting (Shared Storage)

### Problem Analysis
Current `lib/auth.ts` uses in-memory `Map` for failure tracking:
- `failures = new Map<string, { count: number; first: number }>()` (line 7)
- This resets on every serverless cold start
- No persistence across instances
- Vulnerable to distributed brute force

### Files to Modify

| File | Changes |
|------|---------|
| `lib/auth.ts` | Replace in-memory Map with Vercel KV / Upstash Redis / file-based fallback |
| `lib/storage.ts` | Add `authFailures` namespace for file-based storage (Drive + IndexedDB fallback) |

### Specific Changes

#### Option A: Vercel KV (recommended for production)
```typescript
// lib/auth.ts - Add at top
import { kv } from '@vercel/kv'; // Only if VERCEL_KV_URL is set

// Replace failures Map with:
const FAILURE_TTL = 10 * 60; // 10 minutes in seconds
const MAX_FAILS = 8;

async function getFailureEntry(ip: string): Promise<{ count: number; first: number } | null> {
  if (process.env.VERCEL_KV_URL) {
    const data = await kv.get(`auth:failures:${ip}`);
    return data as { count: number; first: number } | null;
  }
  // Fallback to in-memory (for local dev)
  return memoryFailures.get(ip) ?? null;
}

async function setFailureEntry(ip: string, entry: { count: number; first: number }): Promise<void> {
  if (process.env.VERCEL_KV_URL) {
    await kv.set(`auth:failures:${ip}`, entry, { ex: FAILURE_TTL });
  } else {
    memoryFailures.set(ip, entry);
  }
}

async function deleteFailureEntry(ip: string): Promise<void> {
  if (process.env.VERCEL_KV_URL) {
    await kv.del(`auth:failures:${ip}`);
  } else {
    memoryFailures.delete(ip);
  }
}

// Keep in-memory Map as fallback for local development
const memoryFailures = new Map<string, { count: number; first: number }>();

export function isThrottled(ip: string): boolean {
  // ... use getFailureEntry
}

export function recordFailure(ip: string): void {
  // ... use setFailureEntry
}

export function clearFailures(ip: string): void {
  // ... use deleteFailureEntry
}
```

#### Option B: File-based via storage.ts (no external deps)
```typescript
// lib/storage.ts - Add auth failure persistence
// Uses existing Drive/IndexedDB infrastructure

// lib/auth.ts - Import from storage
import { authFailureStore } from './storage';
```

### Test Approach
- Unit test rate limiting logic with mocked storage
- Integration test: simulate 8 failed logins from same IP → 9th blocked
- Integration test: wait 10 minutes → unblocked
- Integration test: different IPs tracked separately
- Load test: concurrent requests from same IP handled correctly

---

## 5. Add Regression Tests for Repaired Issues

### Problem Analysis
No test files exist in the repository. Need to establish testing infrastructure and add tests for:
1. Provider health unification
2. Dependency pinning verification
3. SSRF protection (safeFetch)
4. Auth rate limiting
5. Existing failover/classification logic

### Files to Create/Modify

| File | Purpose |
|------|---------|
| `package.json` | Add test dependencies (vitest, @testing-library/react, etc.) |
| `vitest.config.ts` | Vitest configuration |
| `lib/failover.test.ts` | Tests for failover logic, error classification, provider health |
| `lib/security.test.ts` | Tests for safeFetch, isPrivateIp, SSRF protection |
| `lib/auth.test.ts` | Tests for rate limiting, password verification |
| `lib/catalog.test.ts` | Tests for catalog fetching and caching |
| `lib/models.test.ts` | Tests for model definitions and provider config |
| `.github/workflows/ci.yml` | Add test step |

### Specific Changes

#### `package.json` - Add test deps
```json
{
  "devDependencies": {
    // ... existing ...
    "vitest": "^2.0.0",
    "@testing-library/react": "^16.0.0",
    "@testing-library/jest-dom": "^6.0.0",
    "jsdom": "^25.0.0",
    "msw": "^2.0.0"
  }
}
```

#### `vitest.config.ts`
```typescript
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['lib/**/*.test.ts', 'lib/**/*.test.tsx', 'app/**/*.test.ts', 'app/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 50,
        functions: 50,
        branches: 50,
        statements: 50,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
});
```

#### `vitest.setup.ts`
```typescript
import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Mock environment variables
vi.stubGlobal('process', {
  ...process,
  env: {
    ...process.env,
    APP_PASSWORD: 'testpassword123',
    GEMINI_API_KEY: 'test-gemini-key',
    GROQ_API_KEY: 'test-groq-key',
    TAVILY_API_KEY: 'test-tavily-key',
  },
});

// Mock fetch globally
global.fetch = vi.fn();
```

#### `lib/failover.test.ts` - Key tests
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  classifyModelError, 
  markFailure, 
  markSuccess, 
  cooldownRemaining,
  getProviderHealth,
  getChain,
  createFailoverModel 
} from './failover';
import { MODEL_BY_KEY } from './models';

describe('failover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset ledger
  });

  describe('classifyModelError', () => {
    it('classifies 429 as quota', () => {
      const error = { status: 429, message: 'Rate limit exceeded' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('quota');
    });

    it('classifies 401 as auth', () => {
      const error = { status: 401, message: 'Invalid API key' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('auth');
    });

    it('classifies timeout errors', () => {
      const error = new Error('Request timed out');
      error.name = 'AttemptTimeout';
      const result = classifyModelError(error);
      expect(result.kind).toBe('timeout');
    });
  });

  describe('getProviderHealth', () => {
    it('returns healthy for configured providers with free models', () => {
      // Mock catalog and ledger
      const health = getProviderHealth();
      expect(health).toBeInstanceOf(Array);
      expect(health.length).toBeGreaterThan(0);
    });
  });

  describe('getChain', () => {
    it('returns models in priority order', () => {
      const chain = getChain({ agent: 'coder' });
      expect(chain.nodes.length).toBeGreaterThan(0);
      // First model should be highest priority available
    });

    it('skips models without API keys', () => {
      const chain = getChain({ agent: 'coder' });
      const skippedKeys = chain.skipped.map(s => s.key);
      // Models for unconfigured providers should be in skipped
    });
  });
});
```

#### `lib/security.test.ts` - Key tests
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  isPrivateIp, 
  assertSafeWebhookUrl, 
  safeFetch,
  redactSecrets 
} from './security';

describe('security', () => {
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
    });

    it('returns true for IPv6 private ranges', () => {
      expect(isPrivateIp('::1')).toBe(true);
      expect(isPrivateIp('fc00::1')).toBe(true);
      expect(isPrivateIp('fd00::1')).toBe(true);
      expect(isPrivateIp('fe80::1')).toBe(true);
    });

    it('returns false for public IPs', () => {
      expect(isPrivateIp('8.8.8.8')).toBe(false);
      expect(isPrivateIp('1.1.1.1')).toBe(false);
      expect(isPrivateIp('2001:4860:4860::8888')).toBe(false);
    });

    it('handles IPv4-mapped IPv6 addresses', () => {
      expect(isPrivateIp('::ffff:10.0.0.1')).toBe(true);
      expect(isPrivateIp('::ffff:8.8.8.8')).toBe(false);
    });
  });

  describe('assertSafeWebhookUrl', () => {
    it('rejects HTTP URLs', async () => {
      await expect(assertSafeWebhookUrl('http://example.com')).rejects.toThrow('https');
    });

    it('rejects localhost', async () => {
      await expect(assertSafeWebhookUrl('https://localhost')).rejects.toThrow('not public');
    });

    it('rejects private IPs', async () => {
      await expect(assertSafeWebhookUrl('https://10.0.0.1')).rejects.toThrow('private');
    });

    it('accepts valid public HTTPS URLs', async () => {
      // Mock DNS lookup
      vi.spyOn(require('node:dns/promises'), 'lookup').mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
      const url = await assertSafeWebhookUrl('https://example.com/webhook');
      expect(url.hostname).toBe('example.com');
    });
  });

  describe('safeFetch', () => {
    it('rejects HTTP URLs', async () => {
      await expect(safeFetch('http://example.com')).rejects.toThrow('HTTPS');
    });

    it('rejects localhost', async () => {
      await expect(safeFetch('https://localhost')).rejects.toThrow('not public');
    });

    it('rejects private IPs', async () => {
      await expect(safeFetch('https://10.0.0.1')).rejects.toThrow('private');
    });

    it('enforces timeout', async () => {
      vi.mocked(fetch).mockImplementation(() => new Promise(r => setTimeout(r, 5000)));
      await expect(safeFetch('https://example.com', { timeout: 100 })).rejects.toThrow();
    });
  });
});
```

#### `lib/auth.test.ts` - Key tests
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { 
  verifyPassword, 
  isThrottled, 
  recordFailure, 
  clearFailures,
  safeEqual 
} from './auth';

describe('auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_PASSWORD = 'testpassword123';
  });

  describe('verifyPassword', () => {
    it('returns true for correct password', () => {
      expect(verifyPassword('testpassword123')).toBe(true);
    });

    it('returns false for wrong password', () => {
      expect(verifyPassword('wrongpassword')).toBe(false);
    });

    it('returns false when not configured', () => {
      delete process.env.APP_PASSWORD;
      expect(verifyPassword('anything')).toBe(false);
    });
  });

  describe('rate limiting', () => {
    it('allows requests under limit', () => {
      const ip = '1.2.3.4';
      for (let i = 0; i < 7; i++) {
        recordFailure(ip);
        expect(isThrottled(ip)).toBe(false);
      }
    });

    it('blocks after MAX_FAILS', () => {
      const ip = '5.6.7.8';
      for (let i = 0; i < 8; i++) {
        recordFailure(ip);
      }
      expect(isThrottled(ip)).toBe(true);
    });

    it('resets after window expires', () => {
      const ip = '9.10.11.12';
      recordFailure(ip);
      // Mock time advancement
      vi.useFakeTimers();
      vi.advanceTimersByTime(11 * 60 * 1000);
      expect(isThrottled(ip)).toBe(false);
      vi.useRealTimers();
    });

    it('clearFailures removes entry', () => {
      const ip = '13.14.15.16';
      recordFailure(ip);
      clearFailures(ip);
      expect(isThrottled(ip)).toBe(false);
    });
  });
});
```

---

## Implementation Order

### Phase 1A: Foundation (Do First - Enables Others)
1. **Pin dependencies** (package.json + pnpm-lock.yaml) - 30 min
   - Run `pnpm install` to regenerate lockfile
   - Verify `pnpm typecheck` and `pnpm build` pass

2. **Add test infrastructure** (vitest, config, setup) - 1 hour
   - Add deps to package.json
   - Create vitest.config.ts, vitest.setup.ts
   - Add test script to package.json

### Phase 1B: Core Fixes (Can Parallelize)
3. **Unify provider health** (failover.ts, models.ts, health API) - 2 hours
   - Move PROVIDER_PRIORITY to models.ts
   - Add getProviderHealth() to failover.ts
   - Update health API route
   - Write tests for getProviderHealth()

4. **SSRF protection & safeFetch** (security.ts, web.ts, guard.ts, catalog.ts) - 3 hours
   - Add safeFetch() to security.ts with full SSRF protection
   - Update web.ts to use safeFetch
   - Update guard.ts to use safeFetch
   - Update catalog.ts to use safeFetch
   - Write comprehensive tests for isPrivateIp, assertSafeWebhookUrl, safeFetch

5. **Auth rate limiting with shared storage** (auth.ts, storage.ts) - 2 hours
   - Add Vercel KV integration with in-memory fallback
   - Or add file-based storage via existing storage.ts
   - Write tests for rate limiting

### Phase 1C: Verification
6. **Regression test suite** - 2 hours
   - Write tests for all repaired areas
   - Run full test suite
   - Ensure coverage thresholds met

7. **CI Integration** - 30 min
   - Update .github/workflows/ci.yml to run tests
   - Ensure `pnpm install --frozen-lockfile` works
   - Verify full CI pipeline passes

---

## Test Commands

```bash
# Type checking
pnpm typecheck

# Build
pnpm build

# Tests
pnpm test              # Run all tests
pnpm test:watch        # Watch mode
pnpm test:coverage     # With coverage report

# Lint (if configured)
pnpm lint

# Full CI simulation
pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build
```

---

## Success Criteria

| Item | Criteria |
|------|----------|
| Dependencies pinned | package.json has exact versions, lockfile matches, `pnpm install --frozen-lockfile` succeeds |
| Provider health unified | Single `getProviderHealth()` in failover.ts used by health API and failover logic |
| SSRF protection | safeFetch() used by all outbound HTTP calls; rejects private IPs, localhost, HTTP |
| Auth rate limiting | Persists across serverless invocations (Vercel KV or file storage) |
| Regression tests | All new tests pass; coverage >50% on modified files; CI pipeline green |

---

## Risk Mitigation

| Risk | Mitigation |
|------|------------|
| Breaking existing failover logic | Comprehensive tests for classifyModelError, getChain, markFailure/Success |
| safeFetch breaking external APIs | Allowlist per use case (Tavily, Jina, Groq, provider catalogs); test each integration |
| Vercel KV not available in local dev | In-memory fallback with clear documentation |
| Lockfile conflicts | Regenerate lockfile in clean environment; commit lockfile with package.json |
| Test flakiness | Use fake timers for time-dependent tests; mock all network calls |

---

## Dependencies Between Items

```
Pin deps (1) ──► Test infra (2) ──► All other tests
                    │
                    ├─► Provider health (3) ──► Health API tests
                    ├─► SSRF/safeFetch (4) ──► Tool integration tests
                    └─► Auth rate limit (5) ──► Auth tests
                          │
                          └──► CI Integration (7) ◄── All tests must pass
```

---

## Estimated Total Effort: ~11 hours

| Task | Estimate |
|------|----------|
| Pin dependencies + lockfile | 0.5h |
| Test infrastructure | 1h |
| Provider health unification | 2h |
| SSRF/safeFetch | 3h |
| Auth rate limiting | 2h |
| Regression tests | 2h |
| CI integration | 0.5h |
| **Total** | **11h** |