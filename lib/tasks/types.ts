export type TaskStatus = 'queued' | 'planning' | 'running' | 'waiting_approval' | 'paused' | 'retrying' | 'completed' | 'failed' | 'cancelled';

export const ACTIVE_STATUSES: TaskStatus[] = ['queued', 'planning', 'running', 'retrying'];
export const TERMINAL_STATUSES: TaskStatus[] = ['completed', 'failed', 'cancelled'];

export type ApprovalDecision = 'approved' | 'rejected';

export interface TaskApproval {
  id: string;
  reason: string;
  requestedAt: number;
  decision: ApprovalDecision | null;
  decidedAt: number | null;
}

export interface TaskEvent {
  id: string;
  at: number;
  kind: 'created' | 'status' | 'log' | 'checkpoint' | 'approval' | 'result' | 'error';
  message: string;
  data?: Record<string, unknown>;
}

export interface TaskRecord {
  id: string;
  userId: string;
  type: string;
  title: string;
  request: string;
  phase: string;
  status: TaskStatus;
  /** Meaningful progress 0-100, or null when the task cannot measure it. Never an estimate. */
  progress: number | null;
  step: string;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  completedAt: number | null;
  lastHeartbeatAt: number | null;
  leaseOwner: string | null;
  leaseExpiresAt: number | null;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number | null;
  checkpoint: Record<string, unknown> | null;
  approvals: TaskApproval[];
  pendingApprovalId: string | null;
  resultSummary: string | null;
  outputRefs: string[];
  errorCategory: string | null;
  userMessage: string | null;
  idempotencyKey: string | null;
  /** Set when the user dismisses the task from the Taskbar; the audit record is kept. */
  archivedAt: number | null;
  events: TaskEvent[];
}

/** Valid status transitions; anything else is a programming error and must be rejected. */
export const TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  queued: ['planning', 'running', 'retrying', 'paused', 'cancelled', 'failed'],
  planning: ['running', 'paused', 'retrying', 'cancelled', 'failed'],
  running: ['waiting_approval', 'paused', 'retrying', 'completed', 'failed', 'cancelled'],
  waiting_approval: ['queued', 'running', 'paused', 'cancelled', 'failed'],
  paused: ['queued', 'running', 'cancelled', 'failed'],
  retrying: ['queued', 'planning', 'running', 'paused', 'cancelled', 'failed'],
  completed: [],
  failed: ['queued', 'cancelled'],
  cancelled: [],
};

export function canTransition(from: TaskStatus, to: TaskStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminal(status: TaskStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}
