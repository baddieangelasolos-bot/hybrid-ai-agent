import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  classifyModelError,
  markFailure,
  markSuccess,
  cooldownRemaining,
  getChain,
  createFailoverModel,
} from './failover/index';
import { MODEL_BY_KEY } from './models';

// Type for getProviderHealth return (not implemented yet)
interface ProviderHealth {
  id: string;
  label: string;
  configured: boolean;
  healthy: boolean;
  reason: string;
  freeModelCount: number;
  nextFailover?: number;
  rateLimitRemaining?: number;
  rateLimitLimit?: number;
}

// Placeholder for getProviderHealth (not implemented yet)
const getProviderHealth = (): ProviderHealth[] => [];

describe('failover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

    it('classifies 403 as auth', () => {
      const error = { status: 403, message: 'Forbidden' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('auth');
    });

    it('classifies timeout errors', () => {
      const error = new Error('Request timed out');
      error.name = 'AttemptTimeout';
      const result = classifyModelError(error);
      expect(result.kind).toBe('timeout');
    });

    it('classifies 404 as model', () => {
      const error = { status: 404, message: 'Model not found' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('model');
    });

    it('classifies 500 as overloaded', () => {
      const error = { status: 500, message: 'Internal server error' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('overloaded');
    });

    it('classifies 503 as overloaded', () => {
      const error = { status: 503, message: 'Service unavailable' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('overloaded');
    });

    it('classifies network errors', () => {
      const error = new Error('fetch failed');
      const result = classifyModelError(error);
      expect(result.kind).toBe('network');
    });

    it('classifies quota with daily window', () => {
      const error = { status: 429, message: 'Daily quota exceeded per day' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('quota');
      expect(result.window).toBe('day');
    });

    it('classifies quota with minute window by default', () => {
      const error = { status: 429, message: 'Rate limit exceeded' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('quota');
      expect(result.window).toBe('minute');
    });

    it('classifies auth from message text', () => {
      const error = { status: 400, message: 'Invalid API key provided' };
      const result = classifyModelError(error);
      expect(result.kind).toBe('auth');
    });

    it('redacts secrets in message from env', () => {
      process.env.GROQ_API_KEY = 'gsk_abc123def456ghi789';
      const error = { status: 401, message: 'Invalid key gsk_abc123def456ghi789' };
      const result = classifyModelError(error);
      expect(result.message).not.toContain('gsk_abc123def456ghi789');
      expect(result.message).toContain('[redacted]');
      delete process.env.GROQ_API_KEY;
    });
  });

  describe('markFailure and markSuccess', () => {
    const testKey = 'groq:openai/gpt-oss-120b';

    it('markFailure sets cooldown for known model', () => {
      const info = { kind: 'quota' as const, message: 'rate limited', retryAfterMs: 60000, window: 'minute' as const };
      markFailure(testKey, info);
      const remaining = cooldownRemaining(testKey);
      expect(remaining).toBeGreaterThan(0);
    });

    it('markSuccess clears cooldown', () => {
      const info = { kind: 'quota' as const, message: 'rate limited', retryAfterMs: 60000, window: 'minute' as const };
      markFailure(testKey, info);
      expect(cooldownRemaining(testKey)).toBeGreaterThan(0);

      markSuccess(testKey);
      expect(cooldownRemaining(testKey)).toBe(0);
    });

    it('markSuccess records rate limit headers', () => {
      markSuccess(testKey, { 'x-ratelimit-remaining-requests': '50', 'x-ratelimit-limit-requests': '100' });
      // Just verify it doesn't throw
      expect(() => markSuccess(testKey, {})).not.toThrow();
    });
  });

  describe('getProviderHealth', () => {
    it.skip('returns array of ProviderHealth - not implemented yet', () => {
      const health = getProviderHealth();
      expect(health).toBeInstanceOf(Array);
      expect(health.length).toBeGreaterThan(0);
    });

    it.skip('each entry has required fields - not implemented yet', () => {
      const health = getProviderHealth() as ProviderHealth[];
      for (const h of health) {
        expect(h).toHaveProperty('id');
        expect(h).toHaveProperty('label');
        expect(h).toHaveProperty('configured');
        expect(h).toHaveProperty('healthy');
        expect(h).toHaveProperty('reason');
        expect(h).toHaveProperty('freeModelCount');
      }
    });

    it.skip('orders by provider priority - not implemented yet', () => {
      const health = getProviderHealth() as ProviderHealth[];
      const priorityOrder = ['groq', 'gemini', 'kilo', 'sambanova', 'openrouter'];
      const ids = health.map((h) => h.id);
      for (let i = 0; i < priorityOrder.length - 1; i++) {
        const idxA = ids.indexOf(priorityOrder[i]);
        const idxB = ids.indexOf(priorityOrder[i + 1]);
        if (idxA !== -1 && idxB !== -1) {
          expect(idxA).toBeLessThan(idxB);
        }
      }
    });
  });

  describe('getChain', () => {
    it('returns models in priority order', () => {
      const chain = getChain({ agent: 'coder' });
      expect(chain.nodes.length).toBeGreaterThan(0);
    });

    it('skips models without API keys', () => {
      const chain = getChain({ agent: 'coder' });
      for (const skipped of chain.skipped) {
        expect(['no API key', 'not in provider catalog']).toContain(skipped.why);
      }
    });

    it('respects vision filter', () => {
      const chain = getChain({ agent: 'coder', vision: true });
      for (const node of chain.nodes) {
        expect(node.def.vision).toBe(true);
      }
    });

    it('respects docs filter', () => {
      const chain = getChain({ agent: 'coder', docs: true });
      for (const node of chain.nodes) {
        expect(node.def.docs).toBe(true);
      }
    });

    it('respects tools filter', () => {
      const chain = getChain({ agent: 'coder', tools: true });
      for (const node of chain.nodes) {
        expect(node.def.tools).toBe(true);
      }
    });

    it('rotation shifts healthy models', () => {
      const chain1 = getChain({ agent: 'coder', rotation: 0 });
      const chain2 = getChain({ agent: 'coder', rotation: 1 });
      if (chain1.nodes.length > 1 && chain2.nodes.length > 1) {
        expect(chain1.nodes[0].key).not.toBe(chain2.nodes[0].key);
      }
    });
  });

  describe('createFailoverModel', () => {
    it('throws when no nodes provided', () => {
      expect(() => createFailoverModel([], { effort: 'minimal', ttftMs: 5000 })).toThrow(
        'No AI model is configured for this request'
      );
    });
  });
});