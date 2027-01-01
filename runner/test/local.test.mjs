import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jobList, jobLine, runnerUp } from '../cli/local.mjs';

test('tasks are listed newest first, cleaned, and a broken record is skipped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-l-'));
  assert.deepEqual(jobList(dir), []);
  for (const [id, text] of [['a', JSON.stringify({ createdAt: 1, status: 'done', command: 'ls' })], ['b', JSON.stringify({ createdAt: 2, status: 'running', command: 'x\u001b[2J token=abcdefgh12345678' })], ['c', '{']]) {
    fs.mkdirSync(path.join(dir, 'jobs', id), { recursive: true });
    fs.writeFileSync(path.join(dir, 'jobs', id, 'job.json'), text);
  }
  const jobs = jobList(dir);
  assert.deepEqual(jobs.map((j) => j.status), ['running', 'done']);
  assert.doesNotMatch(jobLine(jobs[0]), /\u001b|abcdefgh12345678/);
});

test('status says whether the local runner answers', async () => {
  assert.equal(await runnerUp(1, async () => ({ json: async () => ({ ok: true }) })), true);
  assert.equal(await runnerUp(1, async () => { throw new Error('refused'); }), false);
});
