export type TaskStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'waiting_approval'
  | 'paused'
  | 'retrying'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export type TaskType = 'chat' | 'coding' | 'browser' | 'research' | 'selfmod' | 'vercel' | 'maintenance';

export interface TaskRecord {
  id: string;
  userId: string;
  conversationId?: string;
  originatingMessageId?: string;
  type: TaskType;
  title: string;
  description?: string;
  status: TaskStatus;
  progressPercent?: number;
  currentPhase?: string;
  currentStep?: string;
  planSummary?: string;
  originalRequest?: string;
  workspaceId?: string;
  branch?: string;
  approvalId?: string;
  requiresApproval: boolean;
  approved: boolean;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  lastHeartbeatAt?: number;
  workerLeaseOwner?: string;
  workerLeaseExpiry?: number;
  retryCount: number;
  maxRetries: number;
  nextRetryAt?: number;
  idempotencyKey: string;
  resultSummary?: string;
  resultArtifactIds?: string[];
  errorCode?: string;
  errorMessage?: string;
  checkpointData?: Record<string, unknown>;
  tags: string[];
  metadata: Record<string, unknown>;
  /** Optimistic locking version for concurrent updates */
  version: number;
  /** Task priority (0 = highest, 10 = lowest, default 5) */
  priority?: number;
  /** Timestamp when task should run (for scheduled tasks) */
  scheduledAt?: number;
}

export interface TaskArtifact {
  id: string;
  taskId: string;
  name: string;
  type: 'text' | 'code' | 'image' | 'file' | 'patch' | 'diff';
  content?: string;
  url?: string;
  size?: number;
  createdAt: number;
  metadata: Record<string, unknown>;
}

export interface TaskEvent {
  id: string;
  taskId: string;
  type: 'status_change' | 'progress' | 'log' | 'checkpoint' | 'approval' | 'error' | 'heartbeat' | 'lease';
  message: string;
  data?: Record<string, unknown>;
  timestamp: number;
}

export interface TaskQueueOptions {
  maxConcurrentPerUser: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  leaseDurationMs: number;
  heartbeatIntervalMs: number;
  staleLeaseAfterMs: number;
}

export interface DeadLetterEntry {
  id: string;
  task: TaskRecord;
  failureReason: string;
  errorCode?: string;
  errorMessage?: string;
  retryCount: number;
  maxRetries: number;
  failedAt: number;
  createdAt: number;
}

export const DEFAULT_QUEUE_OPTIONS: TaskQueueOptions = {
  maxConcurrentPerUser: 3,
  maxRetries: 5,
  retryBaseDelayMs: 1000,
  retryMaxDelayMs: 300000,
  leaseDurationMs: 300000,
  heartbeatIntervalMs: 60000,
  staleLeaseAfterMs: 900000,
};
