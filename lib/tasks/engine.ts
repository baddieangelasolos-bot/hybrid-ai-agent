import { randomUUID } from 'node:crypto';
import { taskStore } from './store';
import {
  DEFAULT_LEASE,
  DEFAULT_RETRY,
  actionAllowed,
  canStartMore,
  isDue,
  isRetryable,
  nextRetryDelay,
  userMessageFor,
  type RetryPolicy,
  type TaskAction,
  type TaskErrorCategory,
} from './policies';
import { canTransition, type TaskEvent, type TaskRecord, type TaskStatus } from './types';

export interface TaskHandlerContext {
  task: TaskRecord;
  /** Persist a checkpoint so the task can resume after an interruption. */
  checkpoint(data: Record<string, unknown>, step: string, progress?: number | null): Promise<void>;
  log(message: string, data?: Record<string, unknown>): Promise<void>;
  setPhase(phase: string, step: string, progress?: number | null): Promise<void>;
  /** Ask the user for approval; the task stops in waiting_approval until they decide. */
  requestApproval(reason: string): Promise<never>;
  signal: AbortSignal;
}

export interface TaskHandlerResult {
  summary: string;
  outputRefs?: string[];
  checkpoint?: Record<string, unknown>;
}

export type TaskHandler = (ctx: TaskHandlerContext) => Promise<TaskHandlerResult>;

const handlers = new Map<string, TaskHandler>();

export function registerTaskHandler(type: string, handler: TaskHandler): void {
  handlers.set(type, handler);
}

export function listTaskTypes(): string[] {
  return [...handlers.keys()];
}

/* ------------------------------- helpers -------------------------------- */

function event(kind: TaskEvent['kind'], message: string, data?: Record<string, unknown>): TaskEvent {
  return { id: randomUUID(), at: Date.now(), kind, message, ...(data ? { data } : {}) };
}

/** Task logs are structured and secret-free by construction: callers pass safe strings. */
export async function pushEvent(task: TaskRecord, kind: TaskEvent['kind'], message: string, data?: Record<string, unknown>): Promise<void> {
  task.events.push(event(kind, message, data));
  if (task.events.length > 200) task.events = task.events.slice(-200);
  task.updatedAt = Date.now();
  await taskStore().save(task);
}

async function transition(task: TaskRecord, to: TaskStatus, message: string): Promise<void> {
  if (!canTransition(task.status, to)) throw new Error('Invalid task transition ' + task.status + ' -> ' + to);
  task.status = to;
  task.updatedAt = Date.now();
  await pushEvent(task, 'status', message);
}

/* ------------------------------ public API ------------------------------ */

export interface CreateTaskInput {
  userId: string;
  type: string;
  title: string;
  request: string;
  idempotencyKey?: string;
  maxAttempts?: number;
}

export async function createTask(input: CreateTaskInput): Promise<{ task: TaskRecord; duplicate: boolean }> {
  const store = taskStore();
  if (input.idempotencyKey) {
    for (const t of await store.all()) {
      if (t.idempotencyKey === input.idempotencyKey && t.userId === input.userId) return { task: t, duplicate: true };
    }
  }
  if (!handlers.has(input.type)) throw new Error('Unknown task type: ' + input.type + ' (registered: ' + listTaskTypes().join(', ') + ')');
  const now = Date.now();
  const task: TaskRecord = {
    id: randomUUID(),
    userId: input.userId,
    type: input.type,
    title: input.title.slice(0, 120),
    request: input.request.slice(0, 4000),
    phase: 'queued',
    status: 'queued',
    progress: null,
    step: 'Waiting for a worker',
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
    lastHeartbeatAt: null,
    leaseOwner: null,
    leaseExpiresAt: null,
    attempts: 0,
    maxAttempts: input.maxAttempts ?? DEFAULT_RETRY.maxAttempts,
    nextRetryAt: null,
    checkpoint: null,
    approvals: [],
    pendingApprovalId: null,
    resultSummary: null,
    outputRefs: [],
    errorCategory: null,
    userMessage: null,
    idempotencyKey: input.idempotencyKey ?? null,
    archivedAt: null,
    events: [event('created', 'Task created')],
  };
  await store.save(task);
  return { task, duplicate: false };
}

export async function getTask(id: string, userId: string): Promise<TaskRecord | null> {
  const t = await taskStore().get(id);
  return t && t.userId === userId ? t : null;
}

export async function listTasks(userId: string): Promise<TaskRecord[]> {
  return (await taskStore().all()).filter((t) => t.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function applyAction(taskId: string, userId: string, action: TaskAction, detail?: string): Promise<TaskRecord> {
  const task = await getTask(taskId, userId);
  if (!task) throw new Error('Task not found.');
  if (!actionAllowed(task.status, action)) throw new Error('Cannot ' + action + ' a task in state ' + task.status + '.');
  switch (action) {
    case 'pause':
      task.leaseOwner = null;
      task.leaseExpiresAt = null;
      task.nextRetryAt = null;
      await transition(task, 'paused', 'Paused by the user');
      break;
    case 'resume':
      task.nextRetryAt = null;
      await transition(task, 'queued', 'Resumed by the user');
      break;
    case 'cancel':
      task.leaseOwner = null;
      task.leaseExpiresAt = null;
      task.completedAt = Date.now();
      await transition(task, 'cancelled', detail ?? 'Cancelled by the user');
      break;
    case 'retry':
      task.attempts = 0;
      task.errorCategory = null;
      task.userMessage = null;
      task.nextRetryAt = null;
      task.completedAt = null;
      await transition(task, 'queued', 'Queued again by the user');
      break;
    case 'archive': {
      task.archivedAt = Date.now();
      task.updatedAt = Date.now();
      await taskStore().save(task);
      break;
    }
    case 'heartbeat':
      task.lastHeartbeatAt = Date.now();
      task.leaseExpiresAt = Date.now() + DEFAULT_LEASE.ttlMs;
      task.updatedAt = Date.now();
      await taskStore().save(task);
      break;
    case 'approve':
    case 'reject': {
      const approval = task.approvals.find((a) => a.id === task.pendingApprovalId);
      if (!approval) throw new Error('No pending approval.');
      approval.decision = action === 'approve' ? 'approved' : 'rejected';
      approval.decidedAt = Date.now();
      task.pendingApprovalId = null;
      await pushEvent(task, 'approval', (action === 'approve' ? 'Approved' : 'Rejected') + ': ' + approval.reason);
      if (action === 'approve') {
        await transition(task, 'queued', 'Approved; waiting for a worker to continue');
      } else {
        task.errorCategory = 'approval-denied';
        task.userMessage = userMessageFor('approval-denied', '');
        task.completedAt = Date.now();
        await transition(task, 'failed', 'Rejected by the user');
      }
      break;
    }
  }
  return task;
}

export interface RunOptions {
  owner: string;
  now?: number;
  retry?: RetryPolicy;
  /** Injected per-task run timeout; worker ticks on serverless must stay short. */
  runTimeoutMs?: number;
}

/**
 * Claims and runs due tasks. Returns what happened so the worker route can report
 * honestly. Abandoned leases (worker died mid-task) are reclaimed automatically.
 */
export async function runDueTasks(opts: RunOptions): Promise<{ claimed: string[]; ran: { id: string; ok: boolean }[] }> {
  const store = taskStore();
  const now = opts.now ?? Date.now();
  const retryPolicy = opts.retry ?? DEFAULT_RETRY;
  const claimed: string[] = [];
  const ran: { id: string; ok: boolean }[] = [];

  for (const due of isDue(await store.all(), now)) {
    if (!canStartMore(await store.all(), due.userId) && due.status !== 'running') continue;
    const task = await store.get(due.id);
    if (!task) continue;
    const leased = await claim(task, opts.owner, now);
    if (!leased) continue;
    claimed.push(task.id);
    const handler = handlers.get(task.type);
    if (!handler) {
      task.errorCategory = 'invalid-request';
      task.userMessage = 'No worker is registered for task type ' + task.type + '.';
      task.completedAt = now;
      await transition(task, 'failed', 'No handler registered');
      ran.push({ id: task.id, ok: false });
      continue;
    }

    const ctx: TaskHandlerContext = {
      task,
      signal: new AbortController().signal,
      checkpoint: async (data, step, progress) => {
        task.checkpoint = data;
        task.step = step;
        if (progress !== undefined) task.progress = progress;
        task.updatedAt = Date.now();
        await pushEvent(task, 'checkpoint', step, data);
      },
      log: async (message, data) => {
        await pushEvent(task, 'log', message, data);
      },
      setPhase: async (phase, step, progress) => {
        task.phase = phase;
        task.step = step;
        if (progress !== undefined) task.progress = progress;
        task.updatedAt = Date.now();
        await pushEvent(task, 'status', phase + ': ' + step);
      },
      requestApproval: async (reason) => {
        const approval = { id: randomUUID(), reason: reason.slice(0, 300), requestedAt: Date.now(), decision: null, decidedAt: null };
        task.approvals.push(approval);
        task.pendingApprovalId = approval.id;
        await transition(task, 'waiting_approval', 'Needs your approval: ' + approval.reason);
        throw new ApprovalRequested();
      },
    };

    try {
      const result = await withTimeout(handler(ctx), opts.runTimeoutMs ?? 120_000);
      task.resultSummary = result.summary;
      task.outputRefs = result.outputRefs ?? [];
      if (result.checkpoint) task.checkpoint = result.checkpoint;
      task.progress = 100;
      task.completedAt = Date.now();
      task.leaseOwner = null;
      task.leaseExpiresAt = null;
      await pushEvent(task, 'result', result.summary);
      await transition(task, 'completed', 'Task completed');
      ran.push({ id: task.id, ok: true });
    } catch (e) {
      if (e instanceof ApprovalRequested) {
        task.leaseOwner = null;
        task.leaseExpiresAt = null;
        ran.push({ id: task.id, ok: true });
        continue;
      }
      await handleFailure(task, e, retryPolicy);
      ran.push({ id: task.id, ok: false });
    }
  }
  return { claimed, ran };
}

class ApprovalRequested extends Error {}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new TimeoutTaskError()), ms);
    })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

class TimeoutTaskError extends Error {}

async function claim(task: TaskRecord, owner: string, now: number): Promise<boolean> {
  if (task.status === 'running' && task.leaseExpiresAt !== null && task.leaseExpiresAt >= now) return false;
  task.leaseOwner = owner;
  task.leaseExpiresAt = now + DEFAULT_LEASE.ttlMs;
  task.lastHeartbeatAt = now;
  task.attempts += 1;
  task.startedAt = task.startedAt ?? now;
  task.nextRetryAt = null;
  const resumed = task.attempts > 1;
  if (task.status === 'running' || task.status === 'retrying' || task.status === 'queued' || task.status === 'paused') {
    task.status = 'running';
    task.updatedAt = now;
    await pushEvent(task, 'status', (resumed ? 'Resumed' : 'Started') + ' by worker ' + owner + ' (attempt ' + task.attempts + ')');
  }
  return true;
}

async function handleFailure(task: TaskRecord, e: unknown, policy: RetryPolicy): Promise<void> {
  const info = classify(e);
  task.leaseOwner = null;
  task.leaseExpiresAt = null;
  task.errorCategory = info.category;
  task.userMessage = userMessageFor(info.category, info.message);
  await pushEvent(task, 'error', info.message, { category: info.category });
  if (isRetryable(info.category) && task.attempts < task.maxAttempts) {
    const delay = nextRetryDelay(policy, task.attempts);
    task.nextRetryAt = Date.now() + delay;
    task.status = 'retrying';
    task.updatedAt = Date.now();
    await pushEvent(task, 'status', 'Attempt ' + task.attempts + ' failed; retrying in about ' + Math.round(delay / 1000) + 's');
    await transition(task, 'queued', 'Scheduled for retry');
  } else {
    task.completedAt = Date.now();
    await transition(task, 'failed', task.userMessage ?? info.message);
  }
}

function classify(e: unknown): { category: TaskErrorCategory; message: string } {
  const message = e instanceof Error ? e.message : String(e);
  const m = message.toLowerCase();
  if (m.includes('quota') || m.includes('resource_exhausted') || m.includes('429')) return { category: 'rate-limit', message };
  if (m.includes('timeout') || e instanceof TimeoutTaskError) return { category: 'timeout', message: 'The task exceeded its time budget.' };
  if (m.includes('unauthorized') || m.includes('forbidden') || m.includes('api key')) return { category: 'auth', message };
  if (m.includes('unavailable') || m.includes('overloaded') || m.includes('503') || m.includes('502')) return { category: 'provider-outage', message };
  if (m.includes('invalid') || m.includes('bad request') || m.includes('400')) return { category: 'invalid-request', message };
  return { category: 'unknown', message };
}

/** Simulated-interruption recovery: re-queues tasks whose lease expired without a heartbeat. */
export async function recoverAbandoned(now: number = Date.now()): Promise<string[]> {
  const recovered: string[] = [];
  for (const t of await taskStore().all()) {
    if (t.status === 'running' && t.leaseExpiresAt !== null && t.leaseExpiresAt < now) {
      t.leaseOwner = null;
      t.leaseExpiresAt = null;
      t.status = 'retrying';
      t.updatedAt = now;
      await pushEvent(t, 'status', 'Worker lease expired; task recovered for retry');
      const store = taskStore();
      t.status = 'queued';
      t.updatedAt = Date.now();
      await store.save(t);
      recovered.push(t.id);
    }
  }
  return recovered;
}
