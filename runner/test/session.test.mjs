import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { saveSession, loadSession, gitInfo } from '../cli/session.mjs';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'edith-s-'));

test('a saved session comes back, private and without secrets', () => {
  const file = path.join(dir(), 'code', 'session.json');
  saveSession(file, [{ role: 'user', content: 'token=abcdefgh12345678' }]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(loadSession(file), [{ role: 'user', content: 'token=***' }]);
  assert.deepEqual(loadSession(file + '.missing'), []);
});

test('/git and /diff show the workspace, and a plain folder gets a plain message', () => {
  const root = dir();
  assert.match(gitInfo('/git', root), /^git: /);
  execFileSync('git', ['init', '-q'], { cwd: root });
  fs.writeFileSync(path.join(root, 'a.txt'), 'one\n');
  execFileSync('git', ['add', 'a.txt'], { cwd: root });
  fs.writeFileSync(path.join(root, 'a.txt'), 'two\n');
  assert.match(gitInfo('/git', root), /a\.txt/);
  assert.match(gitInfo('/diff', root), /\+two/);
});
