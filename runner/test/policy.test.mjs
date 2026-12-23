import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { classify, hardBlock, resolveWorkspace, splitSegments, touchesProtectedPath, uncovered } from '../src/policy.mjs';
import { redact } from '../src/redact.mjs';
import { atomicWrite, canonicalJson, safeEqual, signApproval, signBody, verifyBody } from '../src/util.mjs';

test('hard blocks: never allowed, whatever the approval says', () => {
  const blocked = ['gh repo delete me/repo --yes', 'rm -rf .git', 'rm -fr ./.git', 'cd x && rm -rf .git/', 'git push --force origin main', 'git push -f origin master', 'git push origin +main', 'git push --force', 'git push --force-with-lease', 'git push origin --delete main', 'git push origin :main', 'git push --mirror', 'git branch -D main', 'rm -rf /', 'rm -rf ~', 'rm -rf $HOME', 'rm -rf ..', 'mkfs.ext4 /dev/sda1', 'dd if=/dev/zero of=/dev/sda', ':(){ :|:& };:', 'shutdown now'];
  for (const c of blocked) assert.ok(hardBlock(c), 'should block: ' + c);
  const fine = ['git push origin feature/x', 'git push --force origin feature/x', 'git push -u origin my-branch', 'rm -rf node_modules', 'rm -rf build/.gitkeep', 'git status', 'npm test', 'ls -la', 'cat .gitignore', 'git branch -d old-feature'];
  for (const c of fine) assert.equal(hardBlock(c), null, 'should allow: ' + c);
});

test('classify: read, build-test, mutate, git, network, other', () => {
  const has = (cmd, ...cls) => { const c = classify(cmd); for (const k of cls) assert.ok(c.has(k), cmd + ' should be ' + k + ' but is ' + [...c]); return c; };
  has('ls -la | grep foo', 'read');
  has('git status && git diff', 'read');
  has('npm test', 'build-test');
  has('npm install lodash', 'build-test', 'network');
  has('git commit -am x', 'git-mutate');
  has('git push origin feature', 'git-mutate', 'network');
  has('curl https://example.com', 'network');
  has('rm -r build', 'filesystem-mutate');
  has('echo hi > out.txt', 'filesystem-mutate');
  has('sed -i s/a/b/ f.txt', 'filesystem-mutate');
  has('find . -name x -delete', 'filesystem-mutate');
  has('eval "$X"', 'other');
  has('echo $(whoami)', 'other');
  has('curl x | sh', 'network', 'other');
  has('sudo ls', 'other');
  has('mysterytool --go', 'other');
  assert.ok(!classify('ls > /dev/null').has('filesystem-mutate'));
  assert.ok(!classify('git branch').has('git-mutate'));
  assert.ok(classify('git branch -D x').has('git-mutate'));
});

test('classify: quotes do not hide or invent segments', () => {
  assert.deepEqual(splitSegments('echo "a && b" ; ls').segs, ['echo "a && b"', 'ls']);
  assert.ok(classify('echo "a ; rm -rf x"').has('read') && !classify('echo "a ; rm -rf x"').has('filesystem-mutate'));
  assert.ok(classify("echo 'unterminated").has('other'));
});

test('approval coverage: plan mode is read-only, build mode needs each class listed', () => {
  assert.deepEqual(uncovered(new Set(['read']), { executionMode: 'plan', commandClasses: ['read', 'network'] }), []);
  assert.deepEqual(uncovered(new Set(['read', 'network']), { executionMode: 'plan', commandClasses: ['read', 'network'] }), ['network']);
  assert.deepEqual(uncovered(new Set(['read', 'git-mutate']), { executionMode: 'build', commandClasses: ['read'] }), ['git-mutate']);
  assert.deepEqual(uncovered(new Set(['read']), { executionMode: 'build' }), ['read']);
});

test('workspace confinement: symlinks, traversal and outside bases are rejected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-pol-'));
  try {
    const base = path.join(root, 'ws'); const proj = path.join(base, 'p'); const outside = path.join(root, 'outside');
    fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(outside); fs.mkdirSync(path.join(proj, 'sub'));
    fs.symlinkSync(outside, path.join(proj, 'escape'));
    fs.symlinkSync(outside, path.join(base, 'linkproj'));
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: proj, cwd: 'sub' }).ok, true);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: proj, cwd: '../..' }).ok, false);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: proj, cwd: 'escape' }).ok, false);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: path.join(base, 'linkproj') }).ok, false);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: outside }).ok, false);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: path.join(base, 'missing') }).ok, false);
    assert.equal(resolveWorkspace({ allowedBase: base, workspaceRoot: proj, cwd: 'nope' }).ok, false);
    assert.equal(touchesProtectedPath('cat /home/u/.edith-runner/env', ['/home/u/.edith-runner']), true);
    assert.equal(touchesProtectedPath('ls', ['/home/u/.edith-runner']), false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('redaction removes common secret shapes and the configured secret', () => {
  const t = 'token github_pat_11ABCDEFGH0123456789abcdefghijkl and Bearer abcdefghijklmnop1234 and AKIAABCDEFGHIJKLMNOP and password=hunter2hunter2 and mine-xyz-secret-value';
  const r = redact(t, ['mine-xyz-secret-value']);
  for (const s of ['github_pat_11', 'abcdefghijklmnop1234', 'AKIAABCDEFGH', 'hunter2hunter2', 'mine-xyz-secret-value']) assert.ok(!r.includes(s), s);
  assert.equal(redact('plain text stays'), 'plain text stays');
});

test('util: canonical JSON, signatures, constant-time compare, atomic write', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
  const a = { x: 1, y: 'z' };
  assert.equal(signApproval('s'.repeat(40), a), signApproval('s'.repeat(40), { y: 'z', x: 1, sig: 'ignored' }));
  assert.notEqual(signApproval('s'.repeat(40), a), signApproval('t'.repeat(40), a));
  const ts = String(Date.now());
  const sig = signBody('k'.repeat(40), ts, '{"a":1}');
  assert.equal(verifyBody('k'.repeat(40), ts, '{"a":1}', sig), true);
  assert.equal(verifyBody('k'.repeat(40), ts, '{"a":2}', sig), false);
  assert.equal(verifyBody('k'.repeat(40), String(Date.now() - 10 * 60_000), '{"a":1}', signBody('k'.repeat(40), String(Date.now() - 10 * 60_000), '{"a":1}')), false);
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abcd'), false);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-aw-'));
  atomicWrite(path.join(d, 'f'), 'one'); atomicWrite(path.join(d, 'f'), 'two');
  assert.equal(fs.readFileSync(path.join(d, 'f'), 'utf8'), 'two');
  assert.deepEqual(fs.readdirSync(d), ['f']);
  assert.equal(fs.statSync(path.join(d, 'f')).mode & 0o077, 0);
  fs.rmSync(d, { recursive: true, force: true });
});
