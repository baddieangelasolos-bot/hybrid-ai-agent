import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toPatch } from '../lib/codesessions';

test('git applies the patch and gets the same files; unsafe paths are left out', () => {
  const dir = mkdtempSync(join(tmpdir(), 'patch-'));
  const files = [{ path: 'a/b.txt', content: 'x\ny\n' }, { path: 'c.txt', content: 'no newline' }, { path: '../evil', content: 'z' }];
  execFileSync('git', ['apply', '-'], { cwd: dir, input: toPatch(files) });
  assert.equal(readFileSync(join(dir, 'a/b.txt'), 'utf8'), 'x\ny\n');
  assert.equal(readFileSync(join(dir, 'c.txt'), 'utf8'), 'no newline');
  assert.doesNotMatch(toPatch(files), /evil/);
});
