// A turn that calls a tool must still end with words (bug seen 2026-12-26: "Spiderman game" showed only a trace).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';
import { instantiateAgent, planAgent } from '../lib/orchestrator';

const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } };
const reply = (content: unknown[], reason: string) => ({ content, finishReason: { unified: reason, raw: reason }, usage, warnings: [] });

test('the Lead answers in words after using a tool', async () => {
  const plan = planAgent({ agent: 'auto', permissions: {}, persona: 'default', memory: [], wantMemoryTool: true, extraSpecialists: [], delegate: { run: async () => ({ text: '' }) } } as never);
  assert.ok(plan.toolset.activeNames.length > 0);
  const name = plan.toolset.activeNames[0];
  let n = 0;
  const model = new MockLanguageModelV4({ doGenerate: async () => (n++ === 0
    ? reply([{ type: 'tool-call', toolCallId: '1', toolName: name, input: '{}' }], 'tool-calls')
    : reply([{ type: 'text', text: 'Here is your game.' }], 'stop')) as never });
  const r = await instantiateAgent(plan, model).generate({ prompt: 'Spiderman game' });
  assert.equal(r.text, 'Here is your game.');
});
