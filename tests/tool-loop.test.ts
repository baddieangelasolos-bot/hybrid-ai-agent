// Proves the agent loop in lib/orchestrator.ts: the model asks for a tool, the tool really runs, the result goes back to the model, then the final answer comes out; and maxSteps stops a runaway loop.
// Run: npx tsx --test tests/tool-loop.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV3 } from 'ai/test';
import { instantiateAgent, type AgentPlan } from '@/lib/orchestrator';
import { renderMultiFileWorkspace } from '@/lib/tools/core';

const usage = { inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
const toolCall = (n: number) => ({
  content: [{ type: 'tool-call' as const, toolCallId: 'c' + n, toolName: 'renderMultiFileWorkspace', input: JSON.stringify({ title: 't', files: [{ path: 'a.txt', content: 'hi' }] }) }],
  finishReason: { unified: 'tool-calls' as const, raw: 'tool_calls' },
  usage,
  warnings: [],
});
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] });
const plan = (maxSteps: number) => ({ instructions: 'test', toolset: { tools: { renderMultiFileWorkspace }, toolApproval: undefined }, maxSteps }) as unknown as AgentPlan;

test('tool runs, result returns to the model, final answer comes out', async () => {
  let calls = 0;
  const seenPrompts: unknown[] = [];
  const model = new MockLanguageModelV3({
    doGenerate: async (opts) => {
      seenPrompts.push(opts.prompt);
      calls++;
      return calls === 1 ? toolCall(1) : text('done');
    },
  });
  const res = await instantiateAgent(plan(5), model).generate({ prompt: 'make a file' });
  assert.equal(res.text, 'done');
  assert.equal(res.steps.length, 2);
  const tr = res.steps[0].toolResults[0];
  assert.equal(tr.toolName, 'renderMultiFileWorkspace');
  assert.deepEqual((tr.output as { title: string }).title, 't');
  // the second model call must contain the tool result message
  assert.ok(JSON.stringify(seenPrompts[1]).includes('tool-result'), 'tool result was sent back to the model');
});

test('maxSteps stops a model that keeps calling tools', async () => {
  let calls = 0;
  const model = new MockLanguageModelV3({ doGenerate: async () => toolCall(++calls) });
  const res = await instantiateAgent(plan(3), model).generate({ prompt: 'loop' });
  assert.equal(res.steps.length, 3);
  assert.equal(calls, 3);
});

test('a tool that throws is reported to the model, not a crash', async () => {
  const bad = { renderMultiFileWorkspace: { ...renderMultiFileWorkspace, execute: async () => { throw new Error('boom'); } } };
  let calls = 0;
  const model = new MockLanguageModelV3({ doGenerate: async () => (++calls === 1 ? toolCall(1) : text('recovered')) });
  const res = await instantiateAgent({ ...plan(4), toolset: { tools: bad, toolApproval: undefined } } as unknown as AgentPlan, model).generate({ prompt: 'x' });
  assert.equal(res.text, 'recovered');
});

test('saveMemoryFact has no server execute (the browser must save it) and a secret-looking fact is rejected by the schema', async () => {
  const { saveMemoryFact } = await import('@/lib/tools/core');
  assert.equal((saveMemoryFact as { execute?: unknown }).execute, undefined);
  const schema = (saveMemoryFact as unknown as { inputSchema: { safeParse: (v: unknown) => { success: boolean } } }).inputSchema;
  assert.equal(schema.safeParse({ fact: 'Prefers dark mode', tag: 'preference' }).success, true);
  assert.equal(schema.safeParse({ fact: 'my key is gsk_abcdefghijklmnopqrstuvwxyz0123456789', tag: 'other' }).success, false);
});
