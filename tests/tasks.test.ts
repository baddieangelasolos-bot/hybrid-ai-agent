import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyAction,
  createTask,
  getTask,
  recoverAbandoned,
  registerTaskHandler,
  runDueTasks,
} from '@/lib/tasks/engine';
import { DEFAULT_RETRY, MAX_RUNNING_PER_USER, nextRetryDelay, actionAllowed } from '@/lib/tasks/policies';
import { configureTaskStore, InMemoryTaskStore, restoreSnapshot, snapshotTasks, taskStore } from '@/lib/tasks/store';
import { canTransition, isTerminal, type TaskRecord } from '@/lib/tasks/types';

beforeEach(() => {
  configureTaskStore(new InMemoryTaskStore());
  registerTaskHandler('test-ok', async () => ({ summary: 'done', outputRefs: [] }));
  registerTaskHandler('test-boom', async () => {
    throw new Error('provider unavailable 503');
  });
  let runs = 0;
  registerTaskHandler('test-approval', async (ctx) => {
    runs += 1;
    if (runs === 1) await ctx.requestApproval('About to send a message');
    return { summary: 'finished after approval', outputRefs: [] };
  });
});

describe('state machine', () => {
  it('only allows valid transitions', () => {
    expect(canTransition('queued', 'running')).toBe(true);
    expect(canTransition('running', 'waiting_approval')).toBe(true);
    expect(canTransition('completed', 'running')).toBe(false);
    expect(canTransition('cancelled', 'completed')).toBe(false);
    expect(isTerminal('completed')).toBe(true);
    expect(isTerminal('running')).toBe(false);
  });

  it('allows and denies actions per state', () => {
    expect(actionAllowed('queued', 'pause')).toBe(true);
    expect(actionAllowed('queued', 'approve')).toBe(false);
    expect(actionAllowed('completed', 'cancel')).toBe(false);
    expect(actionAllowed('failed', 'retry')).toBe(true);
    expect(actionAllowed('waiting_approval', 'reject')).toBe(true);
  });
});

describe('retry policy', () => {
  it('backs off exponentially with full jitter inside the bounds', () => {
    for (let attempt = 1; attempt <= 6; attempt++) {
      const upper = Math.min(DEFAULT_RETRY.maxMs, DEFAULT_RETRY.baseMs * 2 ** (attempt - 1));
      expect(nextRetryDelay(DEFAULT_RETRY, attempt, () => 0)).toBe(upper / 2);
      expect(nextRetryDelay(DEFAULT_RETRY, attempt, () => 1)).toBe(upper);
      const real = nextRetryDelay(DEFAULT_RETRY, attempt);
      expect(real).toBeGreaterThanOrEqual(upper / 2);
      expect(real).toBeLessThanOrEqual(upper);
    }
  });
});

describe('createTask idempotency', () => {
  it('returns the existing task for a repeated idempotency key', async () => {
    const first = await createTask({ userId: 'u1', type: 'test-ok', title: 'T', request: 'R', idempotencyKey: 'k1' });
    const second = await createTask({ userId: 'u1', type: 'test-ok', title: 'T', request: 'R', idempotencyKey: 'k1' });
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.task.id).toBe(first.task.id);
  });

  it('rejects unknown task types', async () => {
    await expect(createTask({ userId: 'u1', type: 'nope', title: 'T', request: 'R' })).rejects.toThrow(/Unknown task type/);
  });
});

describe('worker run', () => {
  it('completes a task through its handler', async () => {
    const { task } = await createTask({ userId: 'u1', type: 'test-ok', title: 'T', request: 'R' });
    const out = await runDueTasks({ owner: 'worker-1' });
    expect(out.claimed).toContain(task.id);
    expect(out.ran).toContainEqual({ id: task.id, ok: true });
    const after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('completed');
    expect(after.progress).toBe(100);
    expect(after.resultSummary).toBe('done');
    expect(after.completedAt).not.toBeNull();
  });

  it('retries retryable failures and reports honestly, then fails after max attempts', async () => {
    const { task } = await createTask({ userId: 'u1', type: 'test-boom', title: 'T', request: 'R', maxAttempts: 2 });
    await runDueTasks({ owner: 'w' });
    let after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('queued');
    expect(after.attempts).toBe(1);
    expect(after.nextRetryAt).not.toBeNull();
    expect(after.errorCategory).toBe('provider-outage');
    expect(after.userMessage).toContain('temporarily unavailable');
    expect(after.events.some((e) => e.message.includes('retrying in about'))).toBe(true);

    await runDueTasks({ owner: 'w', now: after.nextRetryAt! + 1 });
    after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('failed');
    expect(after.attempts).toBe(2);
    expect(after.errorCategory).toBe('provider-outage');
  });

  it('pauses for approval, resumes on approve, and fails on reject', async () => {
    const { task } = await createTask({ userId: 'u1', type: 'test-approval', title: 'T', request: 'R' });
    await runDueTasks({ owner: 'w' });
    let after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('waiting_approval');
    expect(after.pendingApprovalId).not.toBeNull();

    await applyAction(task.id, 'u1', 'approve');
    after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('queued');
    expect(after.pendingApprovalId).toBeNull();

    const out = await runDueTasks({ owner: 'w' });
    expect(out.ran).toContainEqual({ id: task.id, ok: true });
    after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('completed');
  });

  it('enforces the per-user concurrency cap', async () => {
    const store = taskStore();
    for (let i = 0; i < MAX_RUNNING_PER_USER; i++) {
      const { task } = await createTask({ userId: 'u1', type: 'test-ok', title: 'H' + i, request: 'R' });
      const running = (await store.get(task.id))!;
      running.status = 'running';
      running.leaseOwner = 'other-worker';
      running.leaseExpiresAt = Date.now() + 60_000;
      await store.save(running);
    }
    const { task: third } = await createTask({ userId: 'u1', type: 'test-ok', title: 'Q', request: 'R' });
    const out = await runDueTasks({ owner: 'w' });
    expect(out.claimed).not.toContain(third.id);
    expect((await getTask(third.id, 'u1'))!.status).toBe('queued');
  });

  it('recovers tasks whose worker lease expired', async () => {
    const { task } = await createTask({ userId: 'u1', type: 'test-ok', title: 'T', request: 'R' });
    const store = taskStore();
    const raw = (await store.get(task.id))!;
    const orphan: TaskRecord = { ...raw, status: 'running', leaseOwner: 'dead-worker', leaseExpiresAt: Date.now() - 1000 };
    await store.save(orphan);
    const recovered = await recoverAbandoned();
    expect(recovered).toContain(task.id);
    const after = (await getTask(task.id, 'u1'))!;
    expect(after.status).toBe('queued');
    expect(after.leaseOwner).toBeNull();
  });
});

describe('snapshot portability', () => {
  it('round-trips tasks and never overwrites a newer local copy', async () => {
    const { task } = await createTask({ userId: 'u1', type: 'test-ok', title: 'T', request: 'R' });
    const snap = snapshotTasks([(await getTask(task.id, 'u1'))!]);

    const fresh = new InMemoryTaskStore();
    configureTaskStore(fresh);
    const restored = await restoreSnapshot(snap);
    expect(restored.restored).toBe(1);
    expect(restored.skipped).toBe(0);

    const newer = (await fresh.get(task.id))!;
    newer.resultSummary = 'local is newer';
    await fresh.save(newer);
    const again = await restoreSnapshot(snap);
    expect(again.skipped).toBe(1);
    expect((await fresh.get(task.id))!.resultSummary).toBe('local is newer');
  });

  it('rejects malformed snapshots', async () => {
    await expect(restoreSnapshot('not json')).rejects.toThrow(/not valid JSON/);
    await expect(restoreSnapshot('{"version":2,"tasks":[]}')).rejects.toThrow(/unsupported shape/);
  });
});
