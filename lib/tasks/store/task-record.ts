import { type TaskRecord, type TaskType, type TaskStatus } from '../types';

export interface CreateTaskInput {
  userId: string;
  title: string;
  type?: string;
  description?: string;
  idempotencyKey?: string;
  requiresApproval?: boolean;
  metadata?: Record<string, unknown>;
  maxRetries?: number;
  tags?: string[];
  conversationId?: string;
  originatingMessageId?: string;
  workspaceId?: string;
  branch?: string;
  approvalId?: string;
  planSummary?: string;
  originalRequest?: string;
  currentPhase?: string;
  currentStep?: string;
  progressPercent?: number;
  id?: string;
  priority?: number;
  scheduledAt?: number;
}

export function createTaskRecord(input: CreateTaskInput, options: { maxRetries: number }): TaskRecord {
  const now = Date.now();
  const record: TaskRecord = {
    id: input.id ?? crypto.randomUUID(),
    userId: input.userId,
    conversationId: input.conversationId,
    originatingMessageId: input.originatingMessageId,
    type: (input.type ?? 'chat') as TaskType,
    title: input.title,
    description: input.description,
    status: input.scheduledAt && input.scheduledAt > now ? 'queued' : 'queued',
    progressPercent: input.progressPercent,
    currentPhase: input.currentPhase,
    currentStep: input.currentStep,
    planSummary: input.planSummary,
    originalRequest: input.originalRequest,
    workspaceId: input.workspaceId,
    branch: input.branch,
    approvalId: input.approvalId,
    requiresApproval: input.requiresApproval ?? false,
    approved: false,
    createdAt: now,
    updatedAt: now,
    retryCount: 0,
    maxRetries: input.maxRetries ?? options.maxRetries,
    idempotencyKey: input.idempotencyKey ?? crypto.randomUUID(),
    tags: input.tags ?? [],
    metadata: input.metadata ?? {},
    version: 1,
    priority: input.priority ?? 5,
    scheduledAt: input.scheduledAt,
  };
  return record;
}

export function updateTaskRecord(
  existing: TaskRecord,
  patch: Partial<TaskRecord>
): TaskRecord {
  return {
    ...existing,
    ...patch,
    updatedAt: Date.now(),
    version: existing.version + 1,
  };
}

export function validateTaskRecord(record: unknown): record is TaskRecord {
  if (!record || typeof record !== 'object') return false;
  const r = record as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.userId === 'string' &&
    typeof r.title === 'string' &&
    typeof r.type === 'string' &&
    typeof r.status === 'string' &&
    typeof r.createdAt === 'number' &&
    typeof r.updatedAt === 'number' &&
    typeof r.retryCount === 'number' &&
    typeof r.maxRetries === 'number' &&
    typeof r.idempotencyKey === 'string' &&
    Array.isArray(r.tags) &&
    typeof r.metadata === 'object' &&
    typeof r.version === 'number'
  );
}

export function setTaskStatus(
  existing: TaskRecord,
  status: TaskStatus,
  now: number = Date.now()
): TaskRecord {
  const updated: TaskRecord = {
    ...existing,
    status,
    updatedAt: now,
    version: existing.version + 1,
    ...(status === 'running' && !existing.startedAt ? { startedAt: now } : {}),
    ...(status === 'completed' ? { completedAt: now } : {}),
    ...(status === 'failed' ? { completedAt: now } : {}),
  };
  return updated;
}

export function setTaskProgress(
  existing: TaskRecord,
  progressPercent: number,
  currentPhase?: string,
  currentStep?: string,
  now: number = Date.now()
): TaskRecord {
  return {
    ...existing,
    progressPercent,
    currentPhase: currentPhase ?? existing.currentPhase,
    currentStep: currentStep ?? existing.currentStep,
    updatedAt: now,
    version: existing.version + 1,
  };
}

export function setTaskCheckpoint(
  existing: TaskRecord,
  data: Record<string, unknown>,
  now: number = Date.now()
): TaskRecord {
  return {
    ...existing,
    checkpointData: { ...(existing.checkpointData ?? {}), ...data },
    updatedAt: now,
    version: existing.version + 1,
  };
}

export function setTaskHeartbeat(
  existing: TaskRecord,
  owner: string,
  leaseDurationMs: number,
  now: number = Date.now()
): TaskRecord {
  return {
    ...existing,
    lastHeartbeatAt: now,
    workerLeaseOwner: owner,
    workerLeaseExpiry: now + leaseDurationMs,
    updatedAt: now,
    version: existing.version + 1,
  };
}

export function incrementTaskRetry(
  existing: TaskRecord,
  errorCode: string | undefined,
  errorMessage: string | undefined,
  calculateBackoff: (retryCount: number) => number,
  now: number = Date.now()
): TaskRecord {
  const retryCount = existing.retryCount + 1;
  const nextRetryAt = now + calculateBackoff(retryCount);
  return {
    ...existing,
    retryCount,
    nextRetryAt,
    status: 'retrying',
    errorCode,
    errorMessage,
    updatedAt: now,
    version: existing.version + 1,
  };
}

export function setTaskPriority(
  existing: TaskRecord,
  priority: number,
  now: number = Date.now()
): TaskRecord {
  return {
    ...existing,
    priority: Math.max(0, Math.min(10, priority)),
    updatedAt: now,
    version: existing.version + 1,
  };
}