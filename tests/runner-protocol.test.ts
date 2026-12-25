// Cloud side of the phone-runner protocol (T27): must agree byte for byte with runner/src (signatures), refuse bad events, and map errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMMAND_CLASSES, RunnerClient, canonicalJson, createApproval, parseRunnerEvent, signApproval, signBody, verifyBody } from '@/lib/runner/protocol';
import * as runnerUtil from '../runner/src/util.mjs';
import { validateApproval } from '../runner/src/approval.mjs';
import { classify } from '../runner/src/policy.mjs';

const SECRET = 'cloud-secret-'.padEnd(48, 'z');
const base = { taskId: 'tsk_1', userId: 'user_1', conversationId: 'conv_1', deviceId: 'dev_abcdef12', workspaceRoot: '/ws/p', executionMode: 'build' as const, actionSummary: 'Run tests', commandClasses: ['read', 'build-test'] as never };

test('signatures agree with the runner, in both directions', () => {
  const v = { b: [1, { z: undefined, y: 'é' }], a: null };
  assert.equal(canonicalJson(v), runnerUtil.canonicalJson(v));
  const a = createApproval(SECRET, base, 1_000_000);
  assert.equal(a.sig, runnerUtil.signApproval(SECRET, a));
  assert.equal(signApproval(SECRET, a), a.sig);
  assert.equal(signBody(SECRET, '123', '{"x":1}'), runnerUtil.signBody(SECRET, '123', '{"x":1}'));
  const ts = String(Date.now());
  assert.equal(runnerUtil.verifyBody(SECRET, ts, 'body', signBody(SECRET, ts, 'body')), true);
  assert.equal(verifyBody(SECRET, ts, 'body', runnerUtil.signBody(SECRET, ts, 'body')), true);
  assert.equal(verifyBody(SECRET, ts, 'body2', signBody(SECRET, ts, 'body')), false);
  assert.equal(verifyBody(SECRET, String(Date.now() - 600_000), 'b', signBody(SECRET, String(Date.now() - 600_000), 'b')), false, 'old timestamps are refused');
  assert.equal(verifyBody(SECRET, null, 'b', null), false);
});

test('an approval made here is accepted by the runner check, and tampering or expiry is not', () => {
  const now = Date.now();
  const a = createApproval(SECRET, base, now);
  const ok = validateApproval(a, { secret: SECRET, deviceId: 'dev_abcdef12', now });
  assert.deepEqual(ok, { ok: true });
  assert.equal(validateApproval({ ...a, workspaceRoot: '/elsewhere' }, { secret: SECRET, deviceId: 'dev_abcdef12', now }).code, 'approval_invalid');
  assert.equal(validateApproval(a, { secret: SECRET, deviceId: 'dev_other', now }).code, 'approval_wrong_device');
  assert.equal(validateApproval(a, { secret: SECRET, deviceId: 'dev_abcdef12', now: now + 11 * 60_000 }).code, 'approval_expired');
  assert.equal(validateApproval(a, { secret: 'x'.repeat(48), deviceId: 'dev_abcdef12', now }).code, 'approval_invalid');
});

test('approval limits: plan mode is read-only, lifetime is capped, classes are unique, the class list matches the runner', () => {
  const plan = createApproval(SECRET, { ...base, executionMode: 'plan', commandClasses: ['network', 'git-mutate'] });
  assert.deepEqual(plan.commandClasses, ['read']);
  const long = createApproval(SECRET, { ...base, ttlMs: 10 * 24 * 3600_000 }, 5);
  assert.equal(long.expiresAt - long.approvedAt, 24 * 3600_000);
  const short = createApproval(SECRET, { ...base, ttlMs: 1 }, 5);
  assert.equal(short.expiresAt - short.approvedAt, 30_000);
  assert.deepEqual(createApproval(SECRET, { ...base, commandClasses: ['read', 'read', 'network'] as never }).commandClasses, ['read', 'network']);
  const runnerClasses = new Set<string>();
  for (const c of ['ls', 'npm test', 'rm x', 'git commit', 'curl x', 'foo']) for (const k of classify(c)) runnerClasses.add(k);
  for (const k of runnerClasses) assert.ok((COMMAND_CLASSES as readonly string[]).includes(k), k);
});

test('runner events are parsed strictly', () => {
  const good = JSON.stringify({ eventId: 'evt_abcdef123', type: 'job.completed', deviceId: 'dev_abcdef12', at: 5, payload: { job: { jobId: 'job_1' } } });
  assert.equal(parseRunnerEvent(good)?.type, 'job.completed');
  for (const bad of ['nope', '{}', JSON.stringify({ eventId: 'x', type: 'job.completed', deviceId: 'dev_abcdef12', payload: {} }), JSON.stringify({ eventId: 'evt_abcdef123', type: 'JOB', deviceId: 'dev_abcdef12', payload: {} }), JSON.stringify({ eventId: 'evt_abcdef123', type: 'job.completed', deviceId: 'dev_abcdef12', payload: [] })]) assert.equal(parseRunnerEvent(bad), null, bad);
});

test('runner client: config, auth header, and every failure maps to a clear code without leaking the secret', async () => {
  assert.equal(RunnerClient.fromEnv({}), null);
  assert.equal(RunnerClient.fromEnv({ CLI_BRIDGE_URL: 'http://x.example.com', CLI_BRIDGE_SECRET: SECRET }), null);
  assert.equal(RunnerClient.fromEnv({ CLI_BRIDGE_URL: 'https://x.example.com', CLI_BRIDGE_SECRET: 'short' }), null);
  const seen: { url: string; auth?: string; body?: string }[] = [];
  const mk = (status: number, text: string, throws = false) => RunnerClient.fromEnv({ CLI_BRIDGE_URL: 'https://edith-cli.example.com/', CLI_BRIDGE_SECRET: SECRET }, async (url, o) => {
    seen.push({ url, auth: o?.headers?.authorization, body: o?.body });
    if (throws) throw new Error('ECONNREFUSED ' + SECRET);
    return { ok: status >= 200 && status < 300, status, url, contentType: 'application/json', text, truncated: false };
  })!;
  const ok = await mk(200, '{"ok":true,"deviceId":"dev_abcdef12","online":true}').status();
  assert.ok(ok.ok && ok.value.deviceId === 'dev_abcdef12');
  assert.deepEqual(seen[0], { url: 'https://edith-cli.example.com/status', auth: 'Bearer ' + SECRET, body: undefined });
  assert.equal((await mk(401, '{"ok":false,"code":"UNAUTHORIZED"}').status()).ok === false && (await mk(401, '{}').status() as { code: string }).code, 'UNAUTHORIZED');
  assert.equal(((await mk(530, 'error code: 1033').status()) as { code: string }).code, 'BRIDGE_OFFLINE');
  assert.equal(((await mk(502, '').status()) as { code: string }).code, 'BRIDGE_OFFLINE');
  const down = (await mk(0, '', true).status()) as { code: string; error: string };
  assert.equal(down.code, 'BRIDGE_OFFLINE'); assert.ok(!down.error.includes(SECRET));
  assert.equal(((await mk(200, 'not json').status()) as { code: string }).code, 'BAD_ANSWER');
  const refused = (await mk(403, '{"ok":false,"code":"approval_scope","error":"The approval does not cover: git-mutate.","missing":["git-mutate"]}').getJob('job_x')) as unknown as { code: string; detail: { missing: string[] } };
  assert.equal(refused.code, 'RUNNER_REFUSED'); assert.deepEqual(refused.detail.missing, ['git-mutate']);
  const a = createApproval(SECRET, base);
  await mk(202, '{"ok":true,"jobId":"job_1","status":"queued"}').submit({ command: 'npm test', idempotencyKey: 'idem-key-0001', approval: a });
  assert.equal(JSON.parse(seen[seen.length - 1].body!).approval.sig, a.sig);
});
