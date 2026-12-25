import test from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { handleCli, toolsFor } from '../lib/cli/server';
import { client, turn } from '../runner/cli/agent.mjs';
import { pair } from '../runner/cli/pair.mjs';

const token = 't'.repeat(40);
const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } };
const model = () => new MockLanguageModelV4({ doStream: async () => ({ stream: simulateReadableStream({ chunks: [
  { type: 'text-start', id: '1' }, { type: 'text-delta', id: '1', delta: 'hi' }, { type: 'text-end', id: '1' },
  { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage },
] as never[] }) }) });

test('plan mode offers no changing tool', () => {
  assert.deepEqual(Object.keys(toolsFor('plan')), ['list_files', 'read_file']);
});
test('terminal endpoint needs its token', async () => {
  const r = await handleCli(new Request('https://x/api/cli', { method: 'POST', body: '{}' }), token, () => null);
  assert.equal(r.status, 401);
});
test('the terminal client reads a real streamed answer', async () => {
  let text = '';
  const ask = client('https://x/api/cli', token, (t: string) => { text += t; }, ((u: string, i: RequestInit) => handleCli(new Request(u, i), token, model)) as never);
  const history: unknown[] = [{ role: 'user', content: 'hello' }];
  assert.equal((await turn(history as never, ask, { mode: 'plan' } as never)).stopped, 'done');
  assert.equal(text, 'hi');
  assert.equal(history.length, 2);
});
test('pairing logs in, then sends the secrets with the session', async () => {
  const seen: string[] = [];
  await pair({ EDITH_APP_URL: 'https://x', CLI_BRIDGE_SECRET: 'a', EDITH_RUNNER_CALLBACK_SECRET: 'b', EDITH_CLI_TOKEN: 'c' }, 'pw', (async (u: string, i: RequestInit) => {
    seen.push(u + ' ' + ((i.headers as Record<string, string>).cookie ?? ''));
    return new Response('{}', { headers: { 'set-cookie': 's=1; Path=/' } });
  }) as never);
  assert.deepEqual(seen, ['https://x/api/auth ', 'https://x/api/runner/pair s=1']);
});
