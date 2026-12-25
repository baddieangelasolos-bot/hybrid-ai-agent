// Cloud side of the phone-runner protocol (T27). Signing must match runner/src/util.mjs byte for byte
// (tests/runner-protocol.test.ts checks both sides). Server only: uses node:crypto.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from '../safe-fetch';

export const COMMAND_CLASSES = ['read', 'build-test', 'filesystem-mutate', 'git-mutate', 'network', 'other'] as const;
export type CommandClass = (typeof COMMAND_CLASSES)[number];
export type ExecutionMode = 'plan' | 'build';
export const MAX_APPROVAL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_APPROVAL_MS = 10 * 60 * 1000;

export interface RunnerApproval {
  approvalId: string;
  taskId: string;
  userId: string;
  conversationId: string;
  deviceId: string;
  workspaceRoot: string;
  executionMode: ExecutionMode;
  approvedAt: number;
  expiresAt: number;
  actionSummary: string;
  commandClasses: CommandClass[];
  sig: string;
}

export const newId = (prefix: string) => prefix + '_' + randomBytes(9).toString('base64url');

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

/** JSON with sorted keys and no undefined values, identical to the runner's canonicalJson. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(o[k])).join(',') + '}';
}

const derive = (secret: string, label: string) => createHmac('sha256', secret).update(label).digest();

export function signApproval(secret: string, approval: Omit<RunnerApproval, 'sig'> & { sig?: string }): string {
  const { sig: _sig, ...rest } = approval;
  return createHmac('sha256', derive(secret, 'edith-approval-v1')).update(canonicalJson(rest)).digest('hex');
}

export interface ApprovalInput {
  taskId: string;
  userId: string;
  conversationId: string;
  deviceId: string;
  workspaceRoot: string;
  executionMode: ExecutionMode;
  actionSummary: string;
  commandClasses: CommandClass[];
  ttlMs?: number;
  approvalId?: string;
}

/** Builds and signs an approval. Call this only after the signed-in owner pressed Approve. */
export function createApproval(secret: string, input: ApprovalInput, now = Date.now()): RunnerApproval {
  const ttl = Math.min(Math.max(input.ttlMs ?? DEFAULT_APPROVAL_MS, 30_000), MAX_APPROVAL_MS);
  const base = {
    approvalId: input.approvalId ?? newId('apr'),
    taskId: input.taskId,
    userId: input.userId,
    conversationId: input.conversationId,
    deviceId: input.deviceId,
    workspaceRoot: input.workspaceRoot,
    executionMode: input.executionMode,
    approvedAt: now,
    expiresAt: now + ttl,
    actionSummary: input.actionSummary.slice(0, 300),
    // plan mode is read-only no matter what was asked for
    commandClasses: (input.executionMode === 'plan' ? ['read'] : [...new Set(input.commandClasses)]) as CommandClass[],
  };
  return { ...base, sig: signApproval(secret, base) };
}

export function signBody(secret: string, timestamp: string | number, body: string): string {
  return 'sha256=' + createHmac('sha256', derive(secret, 'edith-callback-v1')).update(String(timestamp) + '.' + body).digest('hex');
}
export function verifyBody(secret: string, timestamp: string | null, body: string, signature: string | null, now = Date.now(), toleranceMs = 5 * 60 * 1000): boolean {
  const t = Number(timestamp);
  if (!timestamp || !signature || !Number.isFinite(t) || Math.abs(now - t) > toleranceMs) return false;
  return safeEqual(signBody(secret, timestamp, body), signature);
}

// ---- events the runner sends --------------------------------------------------------------------------------------

export interface RunnerEvent {
  eventId: string;
  type: string;
  deviceId: string;
  at: number;
  payload: Record<string, unknown>;
}
export function parseRunnerEvent(body: string): RunnerEvent | null {
  try {
    const e = JSON.parse(body) as Partial<RunnerEvent>;
    if (!e || typeof e.eventId !== 'string' || !/^evt_[A-Za-z0-9_-]{6,}$/.test(e.eventId)) return null;
    if (typeof e.type !== 'string' || !/^[a-z]+\.[a-z_]+$/.test(e.type) || typeof e.deviceId !== 'string' || !/^dev_[A-Za-z0-9_-]{6,}$/.test(e.deviceId)) return null;
    if (!e.payload || typeof e.payload !== 'object' || Array.isArray(e.payload)) return null;
    return { eventId: e.eventId, type: e.type, deviceId: e.deviceId, at: Number(e.at) || 0, payload: e.payload as Record<string, unknown> };
  } catch {
    return null;
  }
}

// ---- client for the runner behind the tunnel ------------------------------------------------------------------------

export type RunnerErrorCode = 'BRIDGE_NOT_CONFIGURED' | 'BRIDGE_OFFLINE' | 'UNAUTHORIZED' | 'RUNNER_REFUSED' | 'BAD_ANSWER';
export type RunnerRes<T> = { ok: true; value: T } | { ok: false; code: RunnerErrorCode; error: string; detail?: Record<string, unknown> };
type Fetcher = (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;

export class RunnerClient {
  constructor(private url: string, private secret: string, private fetcher: Fetcher = safeFetch) {}

  static fromEnv(env: Record<string, string | undefined> = process.env, fetcher?: Fetcher): RunnerClient | null {
    const url = env.CLI_BRIDGE_URL?.trim().replace(/\/+$/, '');
    const secret = env.CLI_BRIDGE_SECRET?.trim();
    if (!url || !secret || secret.length < 32 || !/^https:\/\//.test(url)) return null;
    return new RunnerClient(url, secret, fetcher);
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 15_000): Promise<RunnerRes<T>> {
    let res: SafeFetchResult;
    try {
      res = await this.fetcher(this.url + path, {
        method,
        headers: { authorization: 'Bearer ' + this.secret, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        maxBytes: 400_000,
        timeoutMs,
        contentTypes: ['application/json'],
      });
    } catch (e) {
      return { ok: false, code: 'BRIDGE_OFFLINE', error: 'The phone runner could not be reached: ' + (e instanceof Error ? e.message : String(e)).replace(this.secret, '***').slice(0, 160) };
    }
    if (res.status === 401 || res.status === 403 && /UNAUTHORIZED/.test(res.text)) return { ok: false, code: 'UNAUTHORIZED', error: 'The runner rejected the bridge secret.' };
    if (res.status === 502 || res.status === 503 || res.status === 504 || res.status === 530) return { ok: false, code: 'BRIDGE_OFFLINE', error: 'The tunnel is up but the runner did not answer (status ' + res.status + ').' };
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(res.text) as Record<string, unknown>;
    } catch {
      return { ok: false, code: 'BAD_ANSWER', error: 'The runner answered with something unreadable (status ' + res.status + ').' };
    }
    if (!res.ok || json.ok === false) return { ok: false, code: 'RUNNER_REFUSED', error: String(json.error ?? 'The runner refused (status ' + res.status + ').').slice(0, 300), detail: { status: res.status, code: json.code, missing: json.missing } };
    return { ok: true, value: json as T };
  }

  status() { return this.call<{ deviceId: string; runnerVersion: string; online: boolean; busy: boolean; activeJobIds: string[]; queued: number }>('GET', '/status'); }
  submit(body: { command: string; cwd?: string; timeoutMs?: number; idempotencyKey: string; approval: RunnerApproval }) { return this.call<{ jobId: string; status: string; duplicate?: boolean }>('POST', '/jobs', body); }
  getJob(jobId: string) { return this.call<{ job: Record<string, unknown> }>('GET', '/jobs/' + encodeURIComponent(jobId)); }
  output(jobId: string, stream: 'stdout' | 'stderr', offset = 0) { return this.call<{ data: string; nextOffset: number; size: number; done: boolean }>('GET', '/jobs/' + encodeURIComponent(jobId) + '/output?stream=' + stream + '&offset=' + offset); }
  cancel(jobId: string) { return this.call<{ status: string }>('POST', '/jobs/' + encodeURIComponent(jobId) + '/cancel', {}); }
}
