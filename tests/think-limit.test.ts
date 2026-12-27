// Seen 2026-12-27: a model streamed only "thinking" for minutes; the screen showed dots and no other model was tried.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFailoverModel } from '../lib/failover';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const endless = { specificationVersion: 'v4', provider: 'a', modelId: 'a', doStream: async () => ({ stream: new ReadableStream({
  async pull(c) { await sleep(10); c.enqueue({ type: 'reasoning-delta', id: 'r', delta: 'hmm' }); },
}) }) };
const good = { specificationVersion: 'v4', provider: 'b', modelId: 'b', doStream: async () => ({ stream: new ReadableStream({
  start(c) {
    for (const p of [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: 'answer' }, { type: 'text-end', id: 't' }, { type: 'finish', finishReason: { unified: 'stop' }, usage: {} }]) c.enqueue(p);
    c.close();
  },
}) }) };

test('a model that only thinks is replaced', { timeout: 5000 }, async () => {
  const node = (k: string, model: unknown) => ({ key: k, create: () => model, def: { key: k, label: k, provider: 'groq', reasoning: 'none' } });
  const m = createFailoverModel([node('think-a', endless), node('think-b', good)] as never, { effort: 'low', ttftMs: 1000, idleMs: 1000, thinkMs: 150 } as never);
  const res = await (m as unknown as { doStream(o: unknown): Promise<{ stream: ReadableStream<{ type: string; delta?: string }> }> }).doStream({ prompt: [] });
  let text = '';
  for (const reader = res.stream.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === 'text-delta') text += value.delta;
  }
  assert.equal(text, 'answer');
});
