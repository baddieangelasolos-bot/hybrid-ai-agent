import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_NOTES, addNote, isQuiet, noteFromTask, type Note } from '../lib/notify';

const note = (key: string, at: number): Note => ({ key, type: 'done', title: 't', body: 'b', href: '/', at, read: false });

test('the same event is listed once, newest first, capped', () => {
  let list: Note[] = [];
  list = addNote(list, note('a', 1)).list;
  assert.equal(addNote(list, note('a', 9)).added, false);
  for (let i = 0; i < MAX_NOTES + 5; i++) list = addNote(list, note('k' + i, i + 2)).list;
  assert.equal(list.length, MAX_NOTES);
  assert.equal(list[0].key, 'k' + (MAX_NOTES + 4));
});

test('task states become notes; old and running ones do not', () => {
  const now = 10 * 24 * 3600_000;
  assert.equal(noteFromTask({ taskId: '1', state: 'awaiting_approval', updatedAt: now }, now)?.type, 'approval');
  assert.equal(noteFromTask({ taskId: '1', state: 'failed', updatedAt: now }, now)?.key, 'task:1:failed');
  assert.equal(noteFromTask({ taskId: '1', state: 'running', updatedAt: now }, now), null);
  assert.equal(noteFromTask({ taskId: '1', state: 'succeeded', updatedAt: 0 }, now), null);
});

test('quiet hours wrap over midnight', () => {
  const q = { on: true, from: 22, to: 7 };
  assert.ok(isQuiet(q, 23) && isQuiet(q, 3));
  assert.ok(!isQuiet(q, 12) && !isQuiet({ ...q, on: false }, 23));
});
