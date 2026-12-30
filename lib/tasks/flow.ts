// The task flow (T21 + T29 logic, no HTTP in here): owner decisions, dispatch to the runner, and runner events coming back.
import { redactSecrets } from '../security';
import { createApproval, type RunnerClient, type RunnerEvent } from '../runner/protocol';
import { isFinal, stateForJobStatus, type Task, type TaskResult } from './model';
import { TaskStore, isOnline, type Res } from './store';

export type RunnerLike = Pick<RunnerClient, 'status' | 'submit' | 'cancel'>;
export const APPROVAL_REQUEST_TTL_MS = 15 * 60_000;
const fail = (error: string, code?: string): { ok: false; error: string; code?: string } => ({ ok: false, error, code });

/** An approval request nobody answered for 15 minutes is expired (checked when it is read or acted on). */
export async function expireIfStale(store: TaskStore, task: Task, now = Date.now()): Promise<Task> {
  if (task.state === 'awaiting_approval' && now - task.createdAt > APPROVAL_REQUEST_TTL_MS) {
    const r = await store.transition(task.taskId, 'expired', { note: 'Nobody answered the approval request in time.' }, 'request_timeout');
    if (r.ok) return r.value;
  }
  return task;
}

export async function denyTask(store: TaskStore, taskId: string, userId: string): Promise<Res<Task>> {
  const t = await store.getTask(taskId);
  if (!t.ok) return t;
  if (!t.value || t.value.userId !== userId) return fail('No such task.', 'not_found');
  return store.transition(taskId, 'denied', { note: 'You said no.' }, 'owner_denied');
}

/**
 * Sends again only when no readable answer came back (offline or garbled). Safe because the runner checks the
 * idempotency key first: a job it already has is returned, not run twice. A refusal is never retried.
 */
export async function submitWithRetry<T extends { ok: boolean; code?: string }>(send: () => Promise<T>, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), attempts = 3): Promise<T> {
  let result = await send();
  for (let n = 1; n < attempts && !result.ok && (result.code === 'BRIDGE_OFFLINE' || result.code === 'BAD_ANSWER'); n++) {
    await sleep(500 * 2 ** (n - 1) + Math.random() * 250);
    result = await send();
  }
  return result;
}

/**
 * The owner pressed Approve: sign an approval for exactly this task, send it to the runner, and record what happened.
 * Nothing is sent unless the task is still waiting for approval and the runner answered a status check first.
 */
export async function approveAndDispatch(deps: { store: TaskStore; runner: RunnerLike; secret: string; now?: () => number }, taskId: string, userId: string, opts: { ttlMs?: number } = {}): Promise<Res<Task>> {
  const { store, runner, secret } = deps;
  const now = deps.now ?? Date.now;
  const got = await store.getTask(taskId);
  if (!got.ok) return got;
  if (!got.value || got.value.userId !== userId) return fail('No such task.', 'not_found');
  const task = await expireIfStale(store, got.value, now());
  if (task.state !== 'awaiting_approval') return fail('This task is ' + task.state + ' and can no longer be approved.', 'bad_state');

  const st = await runner.status();
  if (!st.ok) return fail(st.error, st.code); // the task stays waiting: the owner can try again when the phone is back
  if (st.value.deviceId !== task.deviceId) return fail('The runner that answered is a different device than the one this task was made for.', 'wrong_device');

  const approval = createApproval(secret, { taskId, userId, conversationId: task.conversationId, deviceId: task.deviceId, workspaceRoot: task.workspaceRoot, executionMode: task.executionMode, actionSummary: task.actionSummary, commandClasses: task.commandClasses, ttlMs: opts.ttlMs }, now());
  const ok = await store.transition(taskId, 'approved', { approvalId: approval.approvalId, approvalExpiresAt: approval.expiresAt }, 'owner_approved');
  if (!ok.ok) return ok;

  const sent = await submitWithRetry(() => runner.submit({ command: task.command, cwd: task.cwd, timeoutMs: task.timeoutMs, idempotencyKey: taskId, approval }));
  if (!sent.ok) {
    // no readable answer: the job may be running, so never call it failed
    const to = sent.code === 'BRIDGE_OFFLINE' || sent.code === 'BAD_ANSWER' ? 'unknown' : 'failed';
    const f = await store.transition(taskId, to, { note: sent.error, attempts: task.attempts + 1 }, sent.code);
    return f.ok ? { ok: false, error: sent.error, code: sent.code } : f;
  }
  const d = await store.transition(taskId, 'dispatched', { jobId: sent.value.jobId, attempts: task.attempts + 1 }, 'runner_accepted');
  if (d.ok || d.code !== 'bad_transition') return d;
  // a runner event already moved it on
  return store.update(taskId, (t) => ({ ...t, jobId: sent.value.jobId, attempts: task.attempts + 1 }));
}

/** Cancel: a task that never started is cancelled here; a running one is cancelled on the runner and settles when the runner reports back. */
export async function cancelTask(deps: { store: TaskStore; runner: RunnerLike }, taskId: string, userId: string): Promise<Res<Task>> {
  const { store, runner } = deps;
  const t = await store.getTask(taskId);
  if (!t.ok) return t;
  if (!t.value || t.value.userId !== userId) return fail('No such task.', 'not_found');
  const task = t.value;
  if (isFinal(task.state)) return fail('The task already finished (' + task.state + ').', 'bad_state');
  if (task.state === 'awaiting_approval' || task.state === 'approved') return store.transition(taskId, 'cancelled', { note: 'Cancelled before it started.' }, 'owner_cancelled');
  if (!task.jobId) return fail('The task has no job yet.', 'bad_state');
  const r = await runner.cancel(task.jobId);
  if (!r.ok) return fail(r.error, r.code);
  await store.event(taskId, 'task.cancel_requested', {});
  return { ok: true, value: task };
}

const tail = (s: unknown, n = 4000) => redactSecrets(String(s ?? '')).slice(-n);

/** One event from the runner. Safe to deliver twice and out of order: duplicates are dropped, impossible moves are logged and ignored. */
export async function applyRunnerEvent(store: TaskStore, ev: RunnerEvent): Promise<Res<{ applied: boolean; note: string }>> {
  // heartbeats are harmless to repeat, so they use no dedupe row
  if (ev.type === 'device.heartbeat') {
    const h = await store.heartbeat(ev.deviceId, ev.payload as { runnerVersion?: string; busy?: boolean; activeJobId?: string | null });
    return h.ok ? { ok: true, value: { applied: true, note: 'heartbeat' } } : h;
  }
  const first = await store.firstDelivery(ev.eventId);
  if (!first.ok) return first;
  if (!first.value) return { ok: true, value: { applied: false, note: 'duplicate' } };

  const r = await applyJobEvent(store, ev);
  if (!r.ok) await store.forgetDelivery(ev.eventId); // let the runner deliver it again
  return r;
}

async function applyJobEvent(store: TaskStore, ev: RunnerEvent): Promise<Res<{ applied: boolean; note: string }>> {
  if (ev.type !== 'job.started' && ev.type !== 'job.completed') return { ok: true, value: { applied: false, note: 'ignored ' + ev.type } };

  const job = (ev.payload.job ?? {}) as Record<string, unknown>;
  const taskId = typeof job.taskId === 'string' ? job.taskId : '';
  const got = taskId ? await store.getTask(taskId) : null;
  if (got && !got.ok) return got;
  if (!got || !got.value) return { ok: true, value: { applied: false, note: 'unknown task' } };
  const task = got.value;
  if (task.deviceId !== ev.deviceId || (task.jobId && typeof job.jobId === 'string' && task.jobId !== job.jobId)) {
    await store.event(taskId, 'task.event_rejected', { reason: 'device or job mismatch', eventType: ev.type });
    return { ok: true, value: { applied: false, note: 'mismatch' } };
  }
  const to = ev.type === 'job.started' ? 'running' : stateForJobStatus(String(job.status));
  if (!to) return { ok: true, value: { applied: false, note: 'unknown job status' } };
  const trunc = (job.truncated ?? {}) as { stdout?: boolean; stderr?: boolean };
  const result: TaskResult | null = ev.type === 'job.completed'
    ? { jobStatus: String(job.status), exitCode: typeof job.exitCode === 'number' ? job.exitCode : null, durationMs: typeof job.durationMs === 'number' ? job.durationMs : null, stdoutTail: tail(ev.payload.stdoutTail), stderrTail: tail(ev.payload.stderrTail), truncated: !!(trunc.stdout || trunc.stderr), error: (job.error as TaskResult['error']) ?? null }
    : null;
  const r = await store.transition(taskId, to, { jobId: typeof job.jobId === 'string' ? job.jobId : task.jobId, ...(result ? { result } : {}) }, ev.type);
  if (!r.ok) {
    if (r.code !== 'bad_transition') return r;
    await store.event(taskId, 'task.late_event', { eventType: ev.type, jobStatus: job.status, state: task.state });
    return { ok: true, value: { applied: false, note: r.error } };
  }
  return { ok: true, value: { applied: true, note: to } };
}

export { isOnline };
