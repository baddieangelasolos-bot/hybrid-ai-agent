import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTeamTool } from '../lib/sdk/team';

type Out = { ok: boolean; notes?: { ok: boolean; answer: string }[] };
const run = (t: ReturnType<typeof makeTeamTool>, mode: 'relay' | 'parallel', who: string[]) =>
  (t.execute as unknown as (a: unknown, b: unknown) => Promise<Out>)({ mode, members: who.map((specialist) => ({ specialist, task: 'do part' })) }, {});

test('relay members read earlier work; parallel members do not', async () => {
  const seen: string[] = [];
  const host = { run: async (a: string, task: string) => { seen.push(task); return a + '-result'; } };
  await run(makeTeamTool(host as never), 'relay', ['reasoner', 'coder']);
  assert.match(seen[1], /reasoner-result/);
  seen.length = 0;
  await run(makeTeamTool(host as never), 'parallel', ['reasoner', 'coder']);
  assert.ok(seen.every((s) => !s.includes('-result')));
});
test('one failure does not stop the team, and the team has a limit', async () => {
  const t = makeTeamTool({ run: async (a: string) => { if (a === 'coder') throw new Error('busy'); return 'ok'; } } as never);
  const r = await run(t, 'relay', ['coder', 'writer', 'study', 'quick']);
  assert.deepEqual(r.notes?.map((n) => n.ok), [false, true, true, true]);
  assert.equal((await run(t, 'relay', ['coder', 'writer', 'quick'])).ok, false);
});
