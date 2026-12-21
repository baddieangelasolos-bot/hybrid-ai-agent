// Hybrid SDK bridges (T40): workflow engine, guardrails and hooks, validated output, Python worker client, Delegate tool, registry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { END, Graph, loop, parallel, sequence } from '@/lib/sdk/flow';
import { checkHandoff, decide, denyInputHook, maxLength, noSecrets, planModeHook, runGuardrails } from '@/lib/sdk/guard';
import { extractJson, generateValidated } from '@/lib/sdk/structured';
import { callPyWorker, pyWorkerConfig } from '@/lib/sdk/pyworker';
import { DELEGATE_POLICY, makeDelegateTool, wantsDelegation } from '@/lib/sdk/delegate';
import { CHECKED_ON, SDKS, registryProblems } from '@/lib/sdk/registry';
import { planAgent } from '@/lib/orchestrator';
import { resolvePermissions } from '@/lib/connectors/permissions';

interface S { n: number; log: string[]; approved?: boolean }
const noSleep = async () => {};

test('graph: edges, branch loop, and checkpoints are saved after every node', async () => {
  const saved: number[] = [];
  const g = new Graph<S>('count')
    .addNode('inc', (s) => ({ set: { n: s.n + 1, log: [...s.log, 'inc'] } }))
    .addNode('done', (s) => ({ set: { log: [...s.log, 'done'] } }))
    .addBranch('inc', (s) => (s.n < 3 ? 'inc' : 'done'))
    .addEdge('done', END);
  const cp = await g.run({ n: 0, log: [] }, { onCheckpoint: (c) => void saved.push(c.step) });
  assert.equal(cp.status, 'done');
  assert.deepEqual(cp.state.log, ['inc', 'inc', 'inc', 'done']);
  assert.deepEqual(saved, [1, 2, 3, 4, 4]);
  assert.equal(cp.trail.length, 4);
});

test('graph: a loop that never ends stops at the step limit with a plain error', async () => {
  const g = new Graph<S>('loop').addNode('a', () => ({ next: 'a' }));
  const cp = await g.run({ n: 0, log: [] }, { maxSteps: 5 });
  assert.equal(cp.status, 'failed');
  assert.match(cp.error ?? '', /Step limit/);
});

test('graph: a node is retried, then fails with its name; wiring errors are caught', async () => {
  let calls = 0;
  const g = new Graph<S>('retry').addNode('flaky', () => { calls += 1; if (calls < 3) throw new Error('boom'); return { set: { n: 9 } }; });
  assert.equal((await g.run({ n: 0, log: [] }, { retries: 2, sleep: noSleep })).state.n, 9);
  const bad = new Graph<S>('bad').addNode('x', () => { throw new Error('nope'); });
  const cp = await bad.run({ n: 0, log: [] }, { retries: 1, sleep: noSleep });
  assert.equal(cp.status, 'failed');
  assert.match(cp.error ?? '', /Node "x" failed: nope/);
  assert.throws(() => new Graph<S>('w').addNode('a', () => {}).addEdge('a', 'missing').validate(), /unknown node: missing/);
});

test('graph: interrupt waits for a person, resume applies their answer, the saved copy survives JSON', async () => {
  const g = new Graph<S>('approve')
    .addNode('ask', () => ({ interrupt: 'Approve the plan?' }))
    .addNode('act', (s) => ({ set: { log: [...s.log, s.approved ? 'ran' : 'skipped'] } }))
    .addEdge('ask', 'act');
  const cp = await g.run({ n: 0, log: [] });
  assert.equal(cp.status, 'interrupted');
  assert.equal(cp.interrupt, 'Approve the plan?');
  assert.equal(cp.node, 'act');
  const stored = JSON.parse(JSON.stringify(cp)) as typeof cp;
  const done = await g.resume(stored, { approved: true });
  assert.equal(done.status, 'done');
  assert.deepEqual(done.state.log, ['ran']);
  await assert.rejects(g.resume(done), /Only an interrupted run/);
});

test('graph: rewind goes back to an earlier step and runs again with a change', async () => {
  const g = new Graph<S>('t')
    .addNode('one', (s) => ({ set: { n: s.n + 1 } }))
    .addNode('two', (s) => ({ set: { n: s.n * 10 } }))
    .addEdge('one', 'two');
  const cp = await g.run({ n: 0, log: [] });
  assert.equal(cp.state.n, 10);
  const again = await g.rewind(cp, 0, { n: 4 });
  assert.equal(again.state.n, 40);
  assert.equal(again.trail.length, 2);
  await assert.rejects(g.rewind(cp, 9), /No step 9/);
});

test('sequence, parallel and loop combinators', async () => {
  const s0: S = { n: 1, log: [] };
  const seq = await sequence<S>((s) => ({ set: { n: s.n + 1 } }), (s) => ({ set: { n: s.n * 5 } }))(s0);
  assert.equal(seq && seq.set && seq.set.n, 10);
  const par = await parallel<S>(async () => ({ set: { log: ['a'] } }), async () => ({ set: { n: 7 } }))(s0);
  assert.deepEqual(par && par.set, { log: ['a'], n: 7 });
  const lp = await loop<S>((s) => ({ set: { n: s.n + 1 } }), (s) => s.n >= 4, 10)(s0);
  assert.equal(lp && lp.set && lp.set.n, 4);
  const capped = await loop<S>((s) => ({ set: { n: s.n + 1 } }), () => false, 3)(s0);
  assert.equal(capped && capped.set && capped.set.n, 4);
});

test('guardrails fail closed, secrets and length are caught', async () => {
  assert.deepEqual(await runGuardrails('hello', [maxLength(10), noSecrets()]), { ok: true });
  assert.equal((await runGuardrails('x'.repeat(11), [maxLength(10)])).ok, false);
  const secret = 'my key is ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  assert.equal((await runGuardrails(secret, [noSecrets()])).ok, false);
  const broken = await runGuardrails('x', [() => { throw new Error('x'); }]);
  assert.equal(broken.ok, false);
});

test('handoff limits and permission hooks: strictest opinion wins', () => {
  const pol = { allowed: ['writer'], maxPerTurn: 1, maxDepth: 1 };
  assert.equal(checkHandoff(pol, { count: 0, depth: 0 }, 'writer').ok, true);
  assert.equal(checkHandoff(pol, { count: 0, depth: 0 }, 'coder').ok, false);
  assert.equal(checkHandoff(pol, { count: 1, depth: 0 }, 'writer').ok, false);
  assert.equal(checkHandoff(pol, { count: 0, depth: 1 }, 'writer').ok, false);
  const hooks = [planModeHook(['fsWrite']), denyInputHook('fsRead', /\.\.|\.env/)];
  assert.equal(decide(hooks, { tool: 'fsWrite', input: {}, mode: 'plan' }), 'deny');
  assert.equal(decide(hooks, { tool: 'fsWrite', input: {}, mode: 'build' }), 'ask');
  assert.equal(decide(hooks, { tool: 'fsRead', input: { path: '../x' }, mode: 'build' }), 'deny');
  assert.equal(decide([], { tool: 'a', input: {}, mode: 'build' }, 'allow'), 'allow');
});

test('validated output retries with the exact problems, then gives up with a clear error', async () => {
  const schema = z.object({ title: z.string(), n: z.number().int() });
  assert.deepEqual(extractJson('Sure!\n```json\n{"title":"a","n":1}\n```'), { title: 'a', n: 1 });
  assert.deepEqual(extractJson('Here: {"a":[1,2]} thanks'), { a: [1, 2] });
  const seen: (string | null)[] = [];
  const answers = ['not json', '{"title":"a","n":"x"}', '{"title":"ok","n":2}'];
  const r = await generateValidated({ schema, ask: async (i, fb) => { seen.push(fb); return answers[i - 1]; } });
  assert.equal(r.ok && r.value.title, 'ok');
  assert.equal(r.attempts, 3);
  assert.equal(seen[0], null);
  assert.match(seen[2] ?? '', /n:/);
  const bad = await generateValidated({ schema, maxAttempts: 2, ask: async () => '{}' });
  assert.equal(bad.ok, false);
  assert.match(!bad.ok ? bad.error : '', /Still invalid after 2 tries/);
  const down = await generateValidated({ schema, ask: async () => { throw new Error('rate limit'); } });
  assert.match(!down.ok ? down.error : '', /rate limit/);
});

test('python worker client: off without settings, validates, never leaks the token, never throws', async () => {
  assert.equal(pyWorkerConfig({}), null);
  const env = { EDITH_PY_WORKER_URL: 'https://worker.example.com/', EDITH_PY_WORKER_TOKEN: 'tok-secret-1' };
  assert.equal(pyWorkerConfig(env)?.url, 'https://worker.example.com');
  assert.match((await callPyWorker({ framework: 'crewai', task: 'x' }, { env: {} })).error ?? '', /not set up/);
  assert.equal((await callPyWorker({ framework: 'crewai', task: '' }, { env })).ok, false);
  let seen: { url: string; auth?: string; body?: string } | null = null;
  const ok = await callPyWorker({ framework: 'pydantic-ai', task: 'sum' }, { env, fetcher: async (url, o) => {
    seen = { url, auth: o?.headers?.authorization, body: o?.body };
    return { ok: true, status: 200, url, contentType: 'application/json', text: '{"ok":true,"output":{"total":3}}', truncated: false };
  } });
  assert.deepEqual(ok, { ok: true, output: { total: 3 } });
  assert.equal(seen && (seen as { url: string }).url, 'https://worker.example.com/run');
  assert.equal(seen && (seen as { auth?: string }).auth, 'Bearer tok-secret-1');
  const wrong = await callPyWorker({ framework: 'smolagents', task: 'x' }, { env, fetcher: async (url) => ({ ok: true, status: 200, url, contentType: 'application/json', text: '{"nope":1}', truncated: false }) });
  assert.match(wrong.error ?? '', /wrong shape/);
  const boom = await callPyWorker({ framework: 'smolagents', task: 'x' }, { env, fetcher: async () => { throw new Error('connect failed to tok-secret-1'); } });
  assert.equal(boom.ok, false);
  assert.ok(!(boom.error ?? '').includes('tok-secret-1'));
  const http500 = await callPyWorker({ framework: 'smolagents', task: 'x' }, { env, fetcher: async (url) => ({ ok: false, status: 500, url, contentType: 'text/plain', text: 'err', truncated: false }) });
  assert.match(http500.error ?? '', /status 500/);
});

type Exec = (i: { specialist: string; task: string }, o: unknown) => Promise<{ ok: boolean; answer?: string; error?: string }>;
test('delegate tool: runs a specialist, limits to two, blocks secrets and bad targets', async () => {
  const calls: string[] = [];
  const t = makeDelegateTool({ run: async (a, task) => { calls.push(a + ':' + task); return ' answer from ' + a + ' '; } });
  const exec = (t as unknown as { execute: Exec }).execute;
  const r1 = await exec({ specialist: 'writer', task: 'Draft an intro' }, {});
  assert.deepEqual(r1, { ok: true, specialist: 'writer', answer: 'answer from writer' });
  assert.equal((await exec({ specialist: 'coder', task: 'Write a sort' }, {})).ok, true);
  const third = await exec({ specialist: 'quick', task: 'one more' }, {});
  assert.equal(third.ok, false);
  assert.match(third.error ?? '', /limit/);
  assert.equal(calls.length, 2);
  const t2 = makeDelegateTool({ run: async () => 'x' });
  const e2 = (t2 as unknown as { execute: Exec }).execute;
  assert.equal((await e2({ specialist: 'writer', task: 'use ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8' }, {})).ok, false);
  assert.equal((await e2({ specialist: 'selfmod', task: 'do it' }, {})).ok, false);
  const t3 = makeDelegateTool({ run: async () => { throw new Error('no model'); } });
  assert.match((await (t3 as unknown as { execute: Exec }).execute({ specialist: 'writer', task: 'abc def' }, {})).error ?? '', /no model/);
  assert.deepEqual(DELEGATE_POLICY.allowed.includes('auto'), false);
});

test('wantsDelegation is only true for multi-part or long requests', () => {
  assert.equal(wantsDelegation('hi, how are you?'), false);
  assert.equal(wantsDelegation('what is 2+2'), false);
  assert.equal(wantsDelegation('Compare Postgres and MySQL for my app'), true);
  assert.equal(wantsDelegation('research the topic and then write a summary'), true);
  assert.equal(wantsDelegation('x '.repeat(160)), true);
});

test('the Lead gets the delegate tool only when a host is given; specialists and custom agents never do', () => {
  const base = { persona: 'default' as never, skill: null, permissions: resolvePermissions({}), memory: [], incognito: false, wantMemoryTool: false };
  const host = { run: async () => 'x' };
  const lead = planAgent({ ...base, agent: 'auto', delegate: host });
  assert.ok(lead.toolset.activeNames.includes('delegate') && lead.toolset.tools.delegate);
  assert.match(lead.instructions, /call delegate/);
  assert.ok(!planAgent({ ...base, agent: 'auto' }).toolset.activeNames.includes('delegate'));
  assert.ok(!planAgent({ ...base, agent: 'coder', delegate: host }).toolset.activeNames.includes('delegate'));
});

test('registry: 11 SDKs, Python only as external workers, the non-MIT Claude Agent SDK is not added', () => {
  assert.deepEqual(registryProblems(), []);
  assert.equal(CHECKED_ON, '2026-12-21');
  const claude = SDKS.find((s) => s.id === 'claude-agent-sdk');
  assert.ok(claude && claude.status === 'not-added' && !/^MIT/.test(claude.license));
  assert.deepEqual(SDKS.filter((s) => s.runtime === 'python').map((s) => s.id).sort(), ['crewai', 'pydantic-ai', 'smolagents']);
  assert.ok(registryProblems(SDKS.slice(1)).length > 0);
});
