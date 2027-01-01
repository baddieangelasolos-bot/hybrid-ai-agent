import { isFinal } from './model';
// The logic behind the app/api/runner routes (T29), kept free of Next.js so it can be tested.
import { redactSecrets } from '../security';
import { getDurableStore, type DurableStore } from '../durable/store';
import { COMMAND_CLASSES, RunnerClient, parseRunnerEvent, verifyBody, type CommandClass } from '../runner/protocol';
import { applyRunnerEvent, approveAndDispatch, cancelTask, denyTask, expireIfStale, type RunnerLike } from './flow';
import { TUNNEL_RE, URL_KEY, loadRunnerConfig } from './pairing';
import { TaskStore, isOnline, type Res } from './store';

export const OWNER = 'owner'; // EDITH has a single signed-in user
export interface Deps { db: DurableStore | null; runner: RunnerLike | null; secret: string; callbackSecret: string }
export interface Out { status: number; body: Record<string, unknown> }

export async function depsFromEnv(env: Record<string, string | undefined> = process.env): Promise<Deps> {
  const db = getDurableStore(env);
  const c = await loadRunnerConfig(env, db);
  return { db, runner: RunnerClient.fromEnv({ CLI_BRIDGE_URL: c.bridgeUrl, CLI_BRIDGE_SECRET: c.bridgeSecret }), secret: c.bridgeSecret, callbackSecret: c.callbackSecret };
}

const out = (status: number, body: Record<string, unknown>): Out => ({ status, body });
export const MAX_OPEN_TASKS = 10;
const fail = (status: number, message: string, code: string) => out(status, { ok: false, code, message });
const STATUS: Record<string, number> = { not_found: 404, bad_state: 409, bad_transition: 409, conflict: 409, wrong_device: 409, bad_key: 400 };
const from = <T>(r: Res<T>, name: string) => (r.ok ? out(200, { ok: true, [name]: r.value }) : fail(STATUS[r.code ?? ''] ?? 502, r.error, r.code ?? 'error'));
const noStore = () => fail(503, 'Durable storage is not set up.', 'no_storage');
const noRunner = () => fail(503, 'The phone runner is not set up.', 'BRIDGE_NOT_CONFIGURED');

export async function handleCallback(d: Deps, raw: string, headers: Headers): Promise<Out> {
  if (!d.db) return noStore();
  if (d.callbackSecret.length < 32) return fail(503, 'Callbacks are not set up.', 'not_configured');
  if (raw.length > 100_000) return fail(413, 'Too large.', 'too_large');
  if (!verifyBody(d.callbackSecret, headers.get('x-edith-timestamp'), raw, headers.get('x-edith-signature'))) return fail(401, 'Bad signature.', 'UNAUTHORIZED');
  const ev = parseRunnerEvent(raw);
  if (!ev || headers.get('x-edith-event-id') !== ev.eventId) return fail(400, 'Bad event.', 'bad_event');
  const url = ev.type === 'device.heartbeat' ? String((ev.payload as { bridgeUrl?: unknown }).bridgeUrl ?? '') : '';
  if (TUNNEL_RE.test(url)) await d.db.put(URL_KEY, url);
  const r = await applyRunnerEvent(new TaskStore(d.db), ev);
  // 503 makes the runner keep the event and try again
  return r.ok ? out(200, { ok: true, ...r.value }) : fail(503, r.error, 'retry');
}

export async function createTask(d: Deps, input: unknown): Promise<Out> {
  if (!d.db) return noStore();
  if (!d.runner) return noRunner();
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (k: string, max: number) => (typeof i[k] === 'string' && (i[k] as string).trim() && (i[k] as string).length <= max ? (i[k] as string) : '');
  const command = str('command', 8000), key = str('idempotencyKey', 100), conversationId = str('conversationId', 100), summary = str('actionSummary', 300);
  const classes = Array.isArray(i.commandClasses) ? (i.commandClasses.filter((c) => (COMMAND_CLASSES as readonly unknown[]).includes(c)) as CommandClass[]) : [];
  if (!command || !key || !conversationId || !summary || !classes.length || (i.executionMode !== 'plan' && i.executionMode !== 'build')) return fail(400, 'Missing or wrong fields.', 'bad_request');
  if (redactSecrets(command) !== command) return fail(400, 'The command contains something that looks like a secret.', 'secret_in_command');
  const st = await d.runner.status();
  if (!st.ok) return fail(503, st.error, st.code);
  const workspaces = (st.value as { workspaces?: unknown }).workspaces;
  const root = Array.isArray(workspaces) && typeof workspaces[0] === 'string' ? workspaces[0] : '';
  if (!root) return fail(502, 'The runner did not say which folder it works in.', 'BAD_ANSWER');
  const store = new TaskStore(d.db);
  // A limit on open tasks, so a looping model cannot fill the approval list. Repeating the same request is still allowed.
  const seen = await d.db.get('idem/' + key);
  if (seen.ok && !seen.value) {
    const all = await store.listTasks(50);
    if (all.ok && (await Promise.all(all.value.map((t) => expireIfStale(store, t)))).filter((t) => !isFinal(t.state)).length >= MAX_OPEN_TASKS) return fail(429, 'There are already ' + MAX_OPEN_TASKS + ' open phone tasks. Approve, deny or cancel one first.', 'too_many_tasks');
  }
  const r = await store.createTask({ idempotencyKey: key, userId: OWNER, conversationId, deviceId: st.value.deviceId, workspaceRoot: root, cwd: str('cwd', 500) || '.', executionMode: i.executionMode, command, commandClasses: classes, actionSummary: summary });
  return from(r, 'result');
}

export async function listTasks(d: Deps): Promise<Out> {
  if (!d.db) return noStore();
  const store = new TaskStore(d.db);
  const r = await store.listTasks(20);
  if (!r.ok) return from(r, 'tasks');
  return out(200, { ok: true, tasks: await Promise.all(r.value.map((t) => expireIfStale(store, t))) });
}

export async function getTask(d: Deps, id: string): Promise<Out> {
  if (!d.db) return noStore();
  const store = new TaskStore(d.db);
  const t = await store.getTask(id);
  if (!t.ok) return from(t, 'task');
  if (!t.value || t.value.userId !== OWNER) return fail(404, 'No such task.', 'not_found');
  let task = await expireIfStale(store, t.value);
  if ((task.state === 'running' || task.state === 'dispatched') && Date.now() - task.updatedAt > 5 * 60_000) {
    const dev = await store.device(task.deviceId);
    if (dev.ok && !isOnline(dev.value)) {
      const u = await store.transition(id, 'unknown', {}, 'phone_silent');
      if (u.ok) task = u.value;
    }
  }
  const ev = await store.events(id);
  return out(200, { ok: true, task, events: ev.ok ? ev.value : [] });
}

export async function decide(d: Deps, id: string, input: unknown): Promise<Out> {
  if (!d.db) return noStore();
  const decision = (input as { decision?: unknown } | null)?.decision;
  const store = new TaskStore(d.db);
  if (decision === 'deny') return from(await denyTask(store, id, OWNER), 'task');
  if (decision !== 'approve') return fail(400, 'Say approve or deny.', 'bad_request');
  if (!d.runner || d.secret.length < 32) return noRunner();
  return from(await approveAndDispatch({ store, runner: d.runner, secret: d.secret }, id, OWNER), 'task');
}

export async function cancel(d: Deps, id: string): Promise<Out> {
  if (!d.db) return noStore();
  if (!d.runner) return noRunner();
  return from(await cancelTask({ store: new TaskStore(d.db), runner: d.runner }, id, OWNER), 'task');
}

export async function deviceHealth(d: Deps): Promise<Out> {
  if (!d.runner) return out(200, { ok: true, configured: false, online: false });
  const st = await d.runner.status();
  if (!st.ok) return out(200, { ok: true, configured: true, online: false, code: st.code, message: st.error });
  const dev = d.db ? await new TaskStore(d.db).device(st.value.deviceId) : null;
  return out(200, { ok: true, configured: true, online: true, deviceId: st.value.deviceId, busy: st.value.busy, queued: st.value.queued, heartbeatRecent: !!(dev && dev.ok && isOnline(dev.value)) });
}
