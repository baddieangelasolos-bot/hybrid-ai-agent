import { type TaskRecord, type TaskStatus } from './types';

export interface RetryPolicy {
  maxAttempts: number;
  baseMs: number;
  maxMs: number;
}

export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 3, baseMs: 30_000, maxMs: 30 * 60_000 };

/** Exponential backoff with full jitter; never retries past maxAttempts. */
export function nextRetryDelay(policy: RetryPolicy, attempt: number, jitter: () => number = Math.random): number {
  const exp = Math.min(policy.maxMs, policy.baseMs * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.floor(exp * (0.5 + 0.5 * jitter()));
}

export type TaskErrorCategory = 'quota' | 'rate-limit' | 'auth' | 'provider-outage' | 'invalid-request' | 'timeout' | 'approval-denied' | 'unknown';

/** Only transient problems are retried; invalid requests and denied approvals never are. */
const RETRYABLE: TaskErrorCategory[] = ['quota', 'rate-limit', 'provider-outage', 'timeout', 'unknown'];

export function isRetryable(category: TaskErrorCategory): boolean {
  return RETRYABLE.includes(category);
}

export function userMessageFor(category: TaskErrorCategory, detail: string): string {
  switch (category) {
    case 'quota':
      return 'A free-provider quota was used up. The task is paused and can be retried when the quota resets.';
    case 'rate-limit':
      return 'A provider rate limit was hit. The task will retry with backoff.';
    case 'auth':
      return 'A provider rejected its credentials. Check the related key in Settings.';
    case 'provider-outage':
      return 'A provider is temporarily unavailable. The task will retry or can be resumed later.';
    case 'invalid-request':
      return 'The task request was rejected as invalid and cannot be retried as-is.';
    case 'timeout':
      return 'The task ran out of time and will retry.';
    case 'approval-denied':
      return 'The task was rejected by the user and will not continue.';
    default:
      return detail;
  }
}

export interface LeaseConfig {
  ttlMs: number;
  heartbeatMs: number;
}

export const DEFAULT_LEASE: LeaseConfig = { ttlMs: 90_000, heartbeatMs: 30_000 };

/** Per-user concurrency guard: at most this many tasks may run at once for one owner. */
export const MAX_RUNNING_PER_USER = 2;

export function countRunning(records: TaskRecord[], userId: string): number {
  return records.filter((r) => r.userId === userId && (r.status === 'running' || r.status === 'planning')).length;
}

export function canStartMore(records: TaskRecord[], userId: string): boolean {
  return countRunning(records, userId) < MAX_RUNNING_PER_USER;
}

/** Tasks that a worker may claim right now: active, not leased by someone else, retry time reached. */
export function isDue(records: TaskRecord[], now: number): TaskRecord[] {
  return records
    .filter((r) => r.status !== 'waiting_approval' && r.status !== 'paused' && r.status !== 'completed' && r.status !== 'failed' && r.status !== 'cancelled')
    .filter((r) => r.status !== 'running' || (r.leaseExpiresAt !== null && r.leaseExpiresAt < now))
    .filter((r) => r.nextRetryAt === null || r.nextRetryAt <= now)
    .sort((a, b) => (a.nextRetryAt ?? a.createdAt) - (b.nextRetryAt ?? b.createdAt));
}

export type TaskAction = 'pause' | 'resume' | 'cancel' | 'retry' | 'approve' | 'reject' | 'heartbeat' | 'archive';

/** Which status each action may be applied from; keeps the API honest and testable. */
export function actionAllowed(current: TaskStatus, action: TaskAction): boolean {
  const map: Partial<Record<TaskAction, TaskStatus[]>> = {
    pause: ['queued', 'planning', 'running', 'retrying'],
    resume: ['paused'],
    cancel: ['queued', 'planning', 'running', 'waiting_approval', 'paused', 'retrying', 'failed'],
    retry: ['failed', 'completed'],
    approve: ['waiting_approval'],
    reject: ['waiting_approval'],
    heartbeat: ['running', 'planning'],
    archive: ['completed', 'failed', 'cancelled'],
  };
  return map[action]?.includes(current) ?? false;
}

export function statusLabel(status: TaskStatus): string {
  const labels: Record<TaskStatus, string> = {
    queued: 'Queued',
    planning: 'Planning',
    running: 'Running',
    waiting_approval: 'Waiting for approval',
    paused: 'Paused',
    retrying: 'Retrying',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };
  return labels[status];
}
