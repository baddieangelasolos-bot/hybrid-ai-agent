import test from 'node:test';
import assert from 'node:assert/strict';
import { transcript } from '../lib/summary';

const m = (role: string, text: string) => ({ role, parts: [{ type: 'text', text }, { type: 'tool-x', text: 'hidden' }] });

test('short chats are skipped; tool data is left out', () => {
  assert.equal(transcript([m('user', 'hi'), m('assistant', 'hello')]), null);
  assert.equal(transcript([m('user', 'a'), m('assistant', 'b'), m('user', 'c')]), 'Owner: a\nEDITH: b\nOwner: c');
});
