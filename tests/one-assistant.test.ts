import test from 'node:test';
import assert from 'node:assert/strict';
import { planAgent } from '../lib/orchestrator';

const plan = (text: string) => planAgent({ agent: 'auto', permissions: {}, persona: 'default', memory: [], wantMemoryTool: false, phone: 'c', messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text }] }] } as never);

test('one assistant holds the everyday tools', () => {
  const names = plan('hello').toolset.activeNames;
  for (const n of ['renderMultiFileWorkspace', 'webSearch', 'generateImage', 'makeQuiz', 'runOnPhone']) assert.ok(names.includes(n), n);
});
test('the large GitHub tool set is loaded only when the chat is about the repo', () => {
  assert.ok(!plan('make me a quiz').toolset.activeNames.includes('readRepoFile'));
  assert.ok(plan('check my GitHub repo and fix the build').toolset.activeNames.includes('readRepoFile'));
  assert.ok(plan('hello').baseTokens < plan('open a pull request').baseTokens);
});
