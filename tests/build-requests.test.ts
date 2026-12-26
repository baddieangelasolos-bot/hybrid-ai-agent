// Seen 2026-12-26: "Make a spider game ... show it in preview" went to the Lead, which pasted raw HTML into the chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeIntent } from '../lib/router';
import { webSearch } from '../lib/tools/web';

const to = (t: string) => routeIntent(t, { image: false, doc: false }).agent;

test('asking to build something playable goes to the Coder', () => {
  for (const t of ['Make a spider game and show me the game in your workspace. I want to play the game in this chat. Show the game in preview', 'build me a calculator app', 'create a website for my shop', 'make a tic tac toe game']) assert.equal(to(t), 'coder', t);
  assert.notEqual(to('Spiderman game'), 'coder');
  assert.equal(to('make an image of a game controller'), 'image');
});
test('a search asking for too many results is clamped, not failed', () => {
  const s = webSearch.inputSchema as unknown as { parse(v: unknown): { maxResults: number } };
  assert.equal(s.parse({ query: 'spider', maxResults: 10 }).maxResults, 8);
  assert.equal(s.parse({ query: 'spider', maxResults: '3' }).maxResults, 3);
});
