import test from 'node:test';
import assert from 'node:assert/strict';
import { firstMessage, latestFiles, report, summarize } from '../lib/codesessions';

const msg = (...parts: unknown[]) => ({ role: 'assistant', parts });

test('proposed files and a real push move the stage; failures do not', () => {
  const failed = summarize([msg({ type: 'tool-pushToGitHubRepo', state: 'output-available', input: { message: 'fix', files: [{ path: 'a.ts' }] }, output: { pushed: false, error: 'no' } })]);
  assert.equal(failed.stage, 'planning');
  assert.equal(failed.commits, 0);
  const s = summarize([
    msg({ type: 'tool-renderMultiFileWorkspace', state: 'output-available', input: { files: [{ path: 'a.ts' }] }, output: { ok: true } }),
    msg({ type: 'tool-pushToGitHubRepo', state: 'output-available', input: { message: 'fix', files: [{ path: 'b.ts' }] }, output: { pushed: true } }),
  ]);
  assert.equal(s.stage, 'pushed');
  assert.deepEqual(s.files, ['a.ts', 'b.ts']);
  assert.match(report({ id: '1', goal: 'g', repo: '', createdAt: 0 }, s), /Commits pushed: 1/);
});

test('user text is never read as a tool step', () => {
  assert.equal(summarize([{ role: 'user', parts: [{ type: 'tool-pushToGitHubRepo' }] }]).steps.length, 0);
});

test('a new project never sends the agent to a repository', () => {
  assert.match(firstMessage('a game', false), /do not open any repository/);
  assert.match(firstMessage('fix login', true), /existing code in my repository/);
});

test('the newest version of each file wins', () => {
  const run = (content: string) => msg({ type: 'tool-renderMultiFileWorkspace', state: 'output-available', output: { title: 'g', files: [{ path: 'a', content }] } });
  assert.deepEqual(latestFiles([run('1'), run('2')])?.files, [{ path: 'a', content: '2' }]);
  assert.equal(latestFiles([]), null);
});
