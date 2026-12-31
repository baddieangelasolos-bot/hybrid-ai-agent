import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackup, planRestore } from '../lib/restore';

const msg = (text: string) => ({ id: 'm1', role: 'user', parts: [{ type: 'text', text }] });
const file = (threads: unknown[]) => JSON.stringify({ app: 'Hybrid AI Agent', memory: [{ fact: 'likes tea' }], threads });
const chat = (id: string, text: string) => ({ meta: { id, title: 'T', updatedAt: 1 }, messages: [msg(text)] });

test('only our own export is read; unsafe ids and roles are dropped', () => {
  assert.equal(parseBackup('nope'), null);
  assert.equal(parseBackup('{"threads":[]}'), null);
  const b = parseBackup(file([chat('../x', 'a'), chat('ok', 'a'), { meta: { id: 'sys' }, messages: [{ id: '1', role: 'system', parts: [] }] }]));
  assert.deepEqual(b?.threads.map((t) => t.meta.id), ['ok']);
  assert.deepEqual(b?.facts, ['likes tea']);
});
test('existing chats are never overwritten and restoring twice adds nothing', async () => {
  const b = parseBackup(file([chat('a', 'old'), chat('b', 'same'), chat('c', 'new')]))!;
  const have = [{ id: 'a' }, { id: 'b' }] as never[];
  const load = async (id: string) => [msg(id === 'a' ? 'changed here' : id === 'c' ? 'new' : 'same')] as never;
  const out = await planRestore(b, have, load);
  assert.deepEqual(out.map((t) => t.meta.id), ['a-restored', 'c']);
  assert.equal((await planRestore(b, [...have, ...out.map((t) => t.meta)] as never, load)).length, 0);
});

test('a backup from a newer version is refused; the current one is read', () => {
  const body = { app: 'Hybrid AI Agent', threads: [] };
  assert.ok(parseBackup(JSON.stringify({ ...body, version: 1 })));
  assert.equal(parseBackup(JSON.stringify({ ...body, version: 2 })), null);
});
