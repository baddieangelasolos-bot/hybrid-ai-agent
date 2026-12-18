// T41: skills loader + the edge Worker logic. Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSkill, scoreSkill, selectSkills, type Skill } from '@/lib/skillstore';
import { readFileSync, readdirSync } from 'node:fs';

const local = (): Skill[] => readdirSync('skills').filter((f) => /^[a-z0-9-]+\.md$/.test(f) && f !== 'README.md').map((f) => parseSkill(readFileSync('skills/' + f, 'utf8'), f.replace('.md', ''))!);

test('every file in skills/ is a valid skill', () => {
  const all = local();
  assert.ok(all.length >= 4 && all.every(Boolean));
  assert.ok(all.every((s) => s.tags.length > 0 && s.body.length > 50 && s.body.length < 3000));
});
test('bad skill files are rejected', () => {
  assert.equal(parseSkill('no header'), null);
  assert.equal(parseSkill('---\nname: Bad Name!\ndescription: x\n---\nbody'), null);
  assert.equal(parseSkill('---\nname: ok-name\n---\nbody'), null, 'needs a description');
});
test('only matching skills are picked; unrelated tasks get none', () => {
  const all = local();
  assert.equal(selectSkills(all, 'my python script crashes with an error, please fix this bug')[0].name, 'debugging-code');
  assert.equal(selectSkills(all, 'write unit tests for the parser')[0].name, 'writing-tests');
  assert.equal(selectSkills(all, 'how do I push my branch and open a pull request')[0].name, 'git-workflow');
  assert.equal(selectSkills(all, 'find the latest news and cite the sources')[0].name, 'research-and-cite');
  assert.deepEqual(selectSkills(all, 'tell me a joke about cats'), []);
  assert.ok(selectSkills(all, 'debug the failing test and commit the fix', 2).length <= 2);
});

type W = { handleRequest: (r: Request, env: unknown, f?: unknown) => Promise<Response>; sync: (env: unknown, f: unknown) => Promise<{ count: number }>; scoreSkill: typeof scoreSkill; parseSkill: typeof parseSkill };
const loadWorker = async () => (await import('../workers/skills/worker.mjs' as string)) as W;
const fakeKV = () => {
  const m = new Map<string, string>();
  return { m, put: async (k: string, v: string) => void m.set(k, v), get: async (k: string) => m.get(k) ?? null, delete: async (k: string) => void m.delete(k), list: async ({ prefix }: { prefix: string }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
};
const ghFetch = (files: Record<string, string>) => async (url: string) => {
  if (url.includes('api.github.com')) return new Response(JSON.stringify(Object.keys(files).map((name) => ({ name, type: 'file' }))), { status: 200 });
  const name = url.split('/').pop()!;
  return files[name] ? new Response(files[name], { status: 200 }) : new Response('nope', { status: 404 });
};
const files = () => Object.fromEntries(readdirSync('skills').filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync('skills/' + f, 'utf8')]));

test('Worker: same parsing and ranking as the app', async () => {
  const w = await loadWorker();
  for (const s of local()) {
    for (const task of ['fix this crash bug', 'write unit tests', 'git branch push', 'research news sources']) assert.equal(w.scoreSkill(s, task), scoreSkill(s, task), s.name + ' / ' + task);
  }
  assert.deepEqual(w.parseSkill(readFileSync('skills/git-workflow.md', 'utf8')), parseSkill(readFileSync('skills/git-workflow.md', 'utf8')));
});
test('Worker: refuses requests without the key', async () => {
  const w = await loadWorker(); const env = { SKILLS: fakeKV(), SKILLS_WORKER_KEY: 'secret-key-123' };
  assert.equal((await w.handleRequest(new Request('https://x/skills?q=bug'), env)).status, 401);
  assert.equal((await w.handleRequest(new Request('https://x/skills?q=bug', { headers: { Authorization: 'Bearer wrong-key-1234' } }), env)).status, 401);
  assert.equal((await w.handleRequest(new Request('https://x/skills?q=bug'), { SKILLS: fakeKV() })).status, 401, 'no key configured = closed');
});
test('Worker: sync copies skills, answers with only the matching ones, drops removed skills', async () => {
  const w = await loadWorker(); const kv = fakeKV(); const env = { SKILLS: kv, SKILLS_WORKER_KEY: 'secret-key-123' };
  const auth = { headers: { Authorization: 'Bearer secret-key-123' } };
  const r = await w.handleRequest(new Request('https://x/sync', { method: 'POST', ...auth }), env, ghFetch(files()));
  assert.equal(r.status, 200); assert.equal((await r.json() as { count: number }).count, local().length);
  const q = await (await w.handleRequest(new Request('https://x/skills?max=2&q=' + encodeURIComponent('the app crashes, help me debug this error'), auth), env)).json() as { skills: Skill[] };
  assert.equal(q.skills[0].name, 'debugging-code'); assert.ok(q.skills[0].body.includes('Reproduce'));
  assert.deepEqual((await (await w.handleRequest(new Request('https://x/skills?q=' + encodeURIComponent('tell me a joke'), auth), env)).json() as { skills: Skill[] }).skills, []);
  const f = files(); delete f['git-workflow.md'];
  await w.handleRequest(new Request('https://x/sync', { method: 'POST', ...auth }), env, ghFetch(f));
  assert.equal(kv.m.has('skill:git-workflow'), false);
  const h = await (await w.handleRequest(new Request('https://x/health', auth), env)).json() as { count: number };
  assert.equal(h.count, local().length - 1);
});
test('Worker: a failed or empty sync keeps the old copy', async () => {
  const w = await loadWorker(); const kv = fakeKV(); const env = { SKILLS: kv, SKILLS_WORKER_KEY: 'secret-key-123' };
  const auth = { headers: { Authorization: 'Bearer secret-key-123' } };
  await w.handleRequest(new Request('https://x/sync', { method: 'POST', ...auth }), env, ghFetch(files()));
  const before = kv.m.size;
  const bad = await w.handleRequest(new Request('https://x/sync', { method: 'POST', ...auth }), env, async () => new Response('down', { status: 500 }));
  assert.equal(bad.status, 502); assert.equal(kv.m.size, before);
  const empty = await w.handleRequest(new Request('https://x/sync', { method: 'POST', ...auth }), env, ghFetch({ 'junk.md': 'no header' }));
  assert.equal(empty.status, 502); assert.equal(kv.m.size, before);
});
