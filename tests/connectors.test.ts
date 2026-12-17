// Connectors Mode (T14-T17): modes, per-connection switches, @ mentions, enforced on the server. Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildToolsFor } from '@/lib/tools';
import { resolvePermissions } from '@/lib/connectors/permissions';
import { cleanMentions, extractMentions, normalizeControls } from '@/lib/connectors/modes';
import { CONNECTORS, webhookEnvFor } from '@/lib/connectors/registry';

const perms = resolvePermissions({});
const build = (groups: string[], c: Record<string, unknown>, mentions: string[] = []) =>
  buildToolsFor(groups as never, perms, { memory: false, controls: normalizeControls(c), mentions });
const ids = (t: ReturnType<typeof build>) => t.connectors.map((x) => x.id).sort();
type Hook = { execute: (i: { connectorId: string; payload: object }, o: unknown) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } };

test('Zapier is a registered built-in connector with webhook settings and the shared tool', () => {
  const z = CONNECTORS.find((c) => c.id === 'zapier');
  assert.ok(z && z.status === 'active' && z.method === 'webhook' && z.fields[0].env === 'ZAPIER_WEBHOOK_URL' && z.tools[0].name === 'callWebhookConnector');
  assert.deepEqual(webhookEnvFor('zapier'), { url: 'ZAPIER_WEBHOOK_URL' });
  assert.equal(perms.zapier, 'ask');
});

test('both modes on: built-in and Zapier connections are available', () => {
  const t = build(['repo', 'web'], {});
  assert.ok(ids(t).includes('github') && ids(t).includes('zapier') && ids(t).includes('make') && ids(t).includes('web'));
  assert.ok(t.tools.callWebhookConnector);
});

test('Zapier Mode off: Zapier blocked, built-in still works', async () => {
  const t = build(['repo', 'web'], { zapier: false });
  assert.ok(!ids(t).includes('zapier') && ids(t).includes('github'));
  const r = await (t.tools.callWebhookConnector as unknown as Hook).execute({ connectorId: 'zapier', payload: {} }, {});
  assert.equal(r.ok, false); assert.match(r.error ?? '', /switched off or blocked/);
});

test('Built-In Mode off, Zapier on: only Zapier', async () => {
  const t = build(['repo', 'web'], { builtin: false });
  assert.deepEqual(ids(t), ['zapier']);
  assert.ok(!t.tools.pushToGitHubRepo && !t.tools.webSearch);
  const make = await (t.tools.callWebhookConnector as unknown as Hook).execute({ connectorId: 'make', payload: {} }, {});
  assert.match(make.error ?? '', /switched off or blocked/);
  const z = await (t.tools.callWebhookConnector as unknown as Hook).execute({ connectorId: 'zapier', payload: {} }, {});
  assert.match(z.error ?? '', /not configured/, 'an allowed connection reaches the real tool');
});

test('both off: no connections at all', () => {
  const t = build(['repo', 'web', 'mcp'], { builtin: false, zapier: false });
  assert.deepEqual(ids(t), []);
  assert.ok(!t.tools.callWebhookConnector && !t.tools.listGitHubRepos && !t.tools.readWebPage);
});

test('a single connection can be switched off without touching the others', () => {
  const t = build(['repo', 'web'], { off: ['github'] });
  assert.ok(!ids(t).includes('github') && ids(t).includes('vercel') && ids(t).includes('zapier'));
  assert.ok(!t.tools.listGitHubRepos);
});

test('@ mention brings a connection in for an agent that would not hold it, but never past a switch', () => {
  assert.ok(!ids(build(['web'], {})).includes('github'));
  const m = build(['web'], {}, ['github']);
  assert.ok(ids(m).includes('github') && m.tools.listGitHubRepos);
  assert.ok(!ids(build(['web'], { off: ['github'] }, ['github'])).includes('github'));
  assert.ok(!ids(build(['web'], { builtin: false }, ['github'])).includes('github'));
  assert.ok(ids(build(['web'], {}, ['zapier'])).includes('zapier'));
  assert.ok(!ids(build(['web'], { zapier: false }, ['zapier'])).includes('zapier'));
});

test('blocked permission still wins over everything', () => {
  const p = resolvePermissions({ github: 'blocked' });
  const t = buildToolsFor(['repo'] as never, p, { memory: false, controls: normalizeControls({}), mentions: ['github'] });
  assert.ok(!t.connectors.some((c) => c.id === 'github'));
});

test('mention parsing and input cleaning', () => {
  assert.deepEqual(extractMentions('@github fix the readme, then @Zapier and @custom:crm_1.'), ['github', 'zapier', 'custom:crm_1']);
  assert.deepEqual(extractMentions('mail me at a@github.com'), []);
  assert.deepEqual(extractMentions('@unknown thing'), []);
  assert.deepEqual(cleanMentions(['github', 'x y', 5, 'mcp:abc', '../etc']), ['github', 'mcp:abc']);
  assert.deepEqual(normalizeControls(undefined), { builtin: true, zapier: true, off: [] });
  assert.deepEqual(normalizeControls({ builtin: false, off: ['github', 'bad id', 7] }), { builtin: false, zapier: true, off: ['github'] });
});
