// Seen 2026-12-27: "As a team, plan, build and review a spiderman game" went to the Coder alone, so no team ran.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeIntent } from '../lib/router';
import { AGENTS } from '../lib/agents';
import { PLAYBOOKS } from '../lib/playbooks';

test('asking for a team goes to the Lead, who has one', () => {
  for (const t of ['As a team, plan, build and review a spiderman game.', 'use your team to make a quiz app', 'all agents work together on this']) assert.equal(routeIntent(t, { image: false, doc: false }).agent, 'auto', t);
  assert.equal(routeIntent('make a team page website', { image: false, doc: false }).agent, 'coder');
});
test('every agent has its working method built into its instructions', () => {
  for (const [id, a] of Object.entries(AGENTS)) assert.ok(a.prompt.includes(PLAYBOOKS[id as keyof typeof PLAYBOOKS]), id);
});
