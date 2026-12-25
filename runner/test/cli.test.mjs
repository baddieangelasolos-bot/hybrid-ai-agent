import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runTool, turn, MAX_FAILURES } from '../cli/agent.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edc-'));
const yes = async () => true;
const ctx = { root, mode: 'build', approve: yes };
const call = (name, input) => ({ id: 'c1', name, input });

test('paths cannot leave the workspace, also through links', async () => {
  fs.symlinkSync('/etc', path.join(root, 'out'));
  fs.symlinkSync('/tmp/does-not-exist-edc', path.join(root, 'dangling'));
  for (const p of ['../x', '/etc/passwd', 'out/passwd', 'dangling']) assert.equal((await runTool(call('read_file', { path: p }), ctx)).ok, false, p);
});
test('plan mode and a "no" change nothing', async () => {
  for (const c of [{ ...ctx, mode: 'plan' }, { ...ctx, approve: async () => false }]) {
    assert.equal((await runTool(call('write_file', { path: 'a.txt', content: 'x' }), c)).ok, false);
    assert.equal((await runTool(call('run_command', { command: 'touch b.txt' }), c)).ok, false);
  }
  assert.ok(!fs.existsSync(path.join(root, 'a.txt')) && !fs.existsSync(path.join(root, 'b.txt')));
});
test('approved write and command run; dangerous commands never do', async () => {
  assert.equal((await runTool(call('write_file', { path: 'a.txt', content: 'hi' }), ctx)).verified, true);
  assert.equal((await runTool(call('run_command', { command: 'cat a.txt' }), ctx)).output, 'hi');
  assert.match((await runTool(call('run_command', { command: 'rm -rf .git' }), ctx)).error, /Blocked/);
  assert.equal((await runTool(call('run_command', { command: 'sleep 5' }), { ...ctx, timeoutMs: 200 })).stopped, 'timed out');
});
test('the fix loop stops after the retry limit', async () => {
  let n = 0;
  const ask = async () => (n++, { messages: [], toolCalls: [call('run_command', { command: 'false' })] });
  assert.equal((await turn([], ask, ctx)).stopped, 'retry_limit');
  assert.equal(n, MAX_FAILURES);
});
test('bootstrap makes private settings once and prints no secret', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edh-'));
  const run = () => execFileSync('sh', [new URL('../bootstrap.sh', import.meta.url).pathname], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8' });
  const out = run();
  const file = path.join(home, '.edith-runner', 'env');
  const first = fs.readFileSync(file, 'utf8');
  assert.equal(fs.statSync(file).mode & 0o077, 0);
  assert.ok(!out.includes(first.match(/EDITH_CLI_TOKEN=(.+)/)[1]));
  run();
  assert.equal(fs.readFileSync(file, 'utf8'), first);
});
