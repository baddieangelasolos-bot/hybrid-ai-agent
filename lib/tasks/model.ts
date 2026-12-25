// Task model and state machine (T21). One place defines which state can follow which, so a late or duplicate runner event
// can never move a finished task backwards.
import type { CommandClass, ExecutionMode } from '../runner/protocol';

export const TASK_STATES = ['awaiting_approval', 'approved', 'dispatched', 'running', 'succeeded', 'failed', 'cancelled', 'denied', 'expired', 'timed_out', 'interrupted', 'unknown'] as const;
export type TaskState = (typeof TASK_STATES)[number];

const NEXT: Record<TaskState, TaskState[]> = {
  awaiting_approval: ['approved', 'denied', 'expired', 'cancelled'],
  // the runner's event can arrive before its answer to our submit, and a lost answer means "unknown"
  approved: ['dispatched', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted', 'unknown', 'expired'],
  dispatched: ['running', 'succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted', 'unknown'],
  running: ['succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted', 'unknown'],
  // after a restart the runner can only say "unknown"; a later real answer may still settle it
  unknown: ['running', 'succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted'],
  interrupted: [],
  succeeded: [],
  failed: [],
  cancelled: [],
  denied: [],
  expired: [],
  timed_out: [],
};
export const FINAL_STATES: TaskState[] = TASK_STATES.filter((s) => NEXT[s].length === 0);
export const isFinal = (s: TaskState) => NEXT[s].length === 0;
export const canMove = (from: TaskState, to: TaskState) => NEXT[from].includes(to);

export interface TaskResult {
  jobStatus: string;
  exitCode: number | null;
  durationMs: number | null;
  stdoutTail: string;
  stderrTail: string;
  truncated: boolean;
  error?: { code: string; message: string } | null;
}

export interface Task {
  taskId: string;
  idempotencyKey: string;
  userId: string;
  conversationId: string;
  deviceId: string;
  workspaceRoot: string;
  cwd: string;
  executionMode: ExecutionMode;
  command: string;
  commandClasses: CommandClass[];
  actionSummary: string;
  state: TaskState;
  createdAt: number;
  updatedAt: number;
  approvalId: string | null;
  approvalExpiresAt: number | null;
  jobId: string | null;
  timeoutMs: number;
  attempts: number;
  result: TaskResult | null;
  note: string | null;
}

/** Maps a runner job status to a task state. */
export function stateForJobStatus(status: string): TaskState | null {
  switch (status) {
    case 'running': return 'running';
    case 'succeeded': return 'succeeded';
    case 'failed': return 'failed';
    case 'cancelled': return 'cancelled';
    case 'timed_out': return 'timed_out';
    case 'interrupted': return 'interrupted';
    case 'unknown': return 'unknown';
    default: return null;
  }
}
