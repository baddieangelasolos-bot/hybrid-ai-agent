// Local Brain (T20). Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyModelError, cooldownRemaining, getChain, markFailure } from '@/lib/failover';
import { normalizeLocalBrain } from '@/lib/localbrain';

const withEnv = (env: Record<string, string | undefined>, fn: () => void) => {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(env)) { old[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  try { fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const cloud = { GROQ_API_KEY: 'x', GEMINI_API_KEY: 'x' };

test('OFF: the local endpoint is never used, even with models and an address set', () => {
  withEnv({ ...cloud, LOCAL_BRAIN_URL: 'https://brain.example.com/v1' }, () => {
    const c = getChain({ agent: 'auto', local: { enabled: false, models: ['llama3.2:3b'] } });
    assert.equal(c.nodes.some((n) => n.key.startsWith('local:')), false);
    assert.equal(c.skipped.some((s) => s.key.startsWith('local:')), false, 'not even looked at');
    assert.ok(c.nodes.length > 0);
    const none = getChain({ agent: 'auto' });
    assert.equal(none.nodes.some((n) => n.key.startsWith('local:')), false);
  });
});

test('ON: local models are asked first for every agent (also with rotation), cloud follows', () => {
  withEnv({ ...cloud, LOCAL_BRAIN_URL: 'https://brain.example.com/v1' }, () => {
    for (const agent of ['auto', 'coder', 'writer', 'quick'] as const) {
      const c = getChain({ agent, rotation: 7, local: { enabled: true, models: ['llama3.2:3b', 'qwen2.5:7b'] } });
      assert.deepEqual(c.nodes.slice(0, 2).map((n) => n.key), ['local:llama3.2:3b', 'local:qwen2.5:7b'], agent);
      assert.ok(c.nodes.length > 2, 'cloud models are behind them: ' + agent);
    }
    const exact = getChain({ agent: 'auto', exact: true, order: ['groq:openai/gpt-oss-120b'], local: { enabled: true, models: ['m1'] } });
    assert.equal(exact.nodes[0].key, 'local:m1');
  });
});

test('ON but no address (or an unsafe one): skipped with a clear reason, cloud still works', () => {
  for (const url of [undefined, 'http://localhost:11434/v1', 'https://127.0.0.1/v1', 'https://user:pw@brain.example.com/v1']) {
    withEnv({ ...cloud, LOCAL_BRAIN_URL: url }, () => {
      const c = getChain({ agent: 'auto', local: { enabled: true, models: ['llama3'] } });
      assert.equal(c.nodes.some((n) => n.key.startsWith('local:')), false, String(url));
      assert.ok(c.skipped.some((s) => s.key === 'local:llama3' && /LOCAL_BRAIN_URL/.test(s.why)), String(url));
      assert.ok(c.nodes.length > 0);
    });
  }
});

test('offline computer: after one failure the local model drops behind the cloud models', () => {
  withEnv({ ...cloud, LOCAL_BRAIN_URL: 'https://brain.example.com/v1' }, () => {
    const lb = { enabled: true, models: ['offline-model'] };
    assert.equal(getChain({ agent: 'auto', local: lb }).nodes[0].key, 'local:offline-model');
    markFailure('local:offline-model', classifyModelError(Object.assign(new Error('fetch failed'), { code: 'ECONNREFUSED' })));
    assert.ok(cooldownRemaining('local:offline-model') > 0, 'benched for a while so every message does not wait for it');
    const c = getChain({ agent: 'auto', local: lb });
    assert.notEqual(c.nodes[0].key, 'local:offline-model');
    assert.equal(c.nodes[c.nodes.length - 1].key, 'local:offline-model');
  });
});

test('settings are cleaned', () => {
  assert.deepEqual(normalizeLocalBrain(undefined), { enabled: false, models: [] });
  assert.deepEqual(normalizeLocalBrain({ enabled: true, models: ['llama3.2:3b', 'bad name', '../x', 5, 'llama3.2:3b', 'a', 'b', 'c', 'd', 'e'] }), { enabled: true, models: ['llama3.2:3b', 'a', 'b', 'c', 'd'] });
  assert.deepEqual(normalizeLocalBrain({ enabled: 'yes' }), { enabled: false, models: [] });
});
