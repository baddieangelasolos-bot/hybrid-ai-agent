// Error classes and routing policy (T08). Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyModelError, cooldownRemaining, getChain, markFailure } from '@/lib/failover';

const err = (message: string, statusCode?: number) => Object.assign(new Error(message), statusCode ? { statusCode } : {});

test('error classes', () => {
  const k = (m: string, s?: number) => classifyModelError(err(m, s)).kind;
  assert.equal(k('DeepSeek V4 Pro: Insufficient Balance', 402), 'billing');
  assert.equal(k('Verify with a payment method to unlock your account (a temporary $1 hold)'), 'billing');
  assert.equal(k('You exceeded your current quota', 429), 'quota');
  assert.equal(k('Incorrect API key provided', 401), 'auth');
  assert.equal(k('model not found', 404), 'model');
  assert.equal(k('upstream overloaded', 503), 'overloaded');
  assert.equal(k('invalid request body', 400), 'invalid');
  assert.equal(k('something odd'), 'other');
});

test('a billing failure benches the model for hours; an invalid request is not benched', () => {
  process.env.GROQ_API_KEY = 'x';
  markFailure('groq:openai/gpt-oss-120b', classifyModelError(err('Insufficient Balance', 402)));
  assert.ok(cooldownRemaining('groq:openai/gpt-oss-120b') > 5 * 3600_000);
  markFailure('groq:openai/gpt-oss-20b', classifyModelError(err('bad request', 400)));
  assert.equal(cooldownRemaining('groq:openai/gpt-oss-20b'), 0);
});

test('switched-off providers never appear in a chain, even with keys set', () => {
  process.env.GROQ_API_KEY = 'x'; process.env.GEMINI_API_KEY = 'x';
  const c = getChain({ agent: 'auto', disabled: ['groq', 'gemini', 'kilo', 'mistral', 'sambanova', 'deepseek', 'openrouter', 'experimental'] });
  assert.equal(c.nodes.length, 0);
});

test('Kilo (anonymous free route) is usable without a key, other providers are skipped without a key', () => {
  for (const v of ['GROQ_API_KEY', 'GEMINI_API_KEY', 'MISTRAL_API_KEY', 'SAMBANOVA_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[v];
  const c = getChain({ agent: 'auto' });
  assert.ok(c.nodes.length > 0 && c.nodes.every((n) => n.key.startsWith('kilo:') || n.key.startsWith('experimental:')), 'only keyless routes are used: ' + c.nodes.map((n) => n.key).join(','));
  assert.ok(c.skipped.some((s) => s.why === 'no API key'));
});

test('every model carries a pricing note (unknown pricing = not allowed), and only DeepSeek is marked pay-as-you-go', async () => {
  const { MODELS } = await import('@/lib/models');
  const noNote = MODELS.filter((m) => !m.free || m.free.trim().length < 3).map((m) => m.key);
  assert.deepEqual(noNote, []);
  const paygo = [...new Set(MODELS.filter((m) => /pay-as-you-go/i.test(m.free)).map((m) => m.provider))];
  assert.deepEqual(paygo, ['deepseek']);
});
