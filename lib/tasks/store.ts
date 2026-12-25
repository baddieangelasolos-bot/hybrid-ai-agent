// Durable task store (T21) on top of DurableStore. Layout (all keys are plain text, values JSON):
//   task/<id>            the task record            (updated with compare-and-swap, retried on conflict)
//   tidx/<inv-ts>-<id>   newest-first index         (written once at creation)
//   idem/<key>           idempotency key -> taskId  (first writer wins)
//   tev/<id>/<ts>-<rand> append-only event log
//   cb/<eventId>         runner callbacks already processed (dedupe)
//   dev/<deviceId>       device record (heartbeat)
import { redactSecrets } from '../security';
import type { DurableStore } from '../durable/store';
import { newId } from '../runner/protocol';
import { canMove, type Task, type TaskState } from './model';

export type Res<T> = { ok: true; value: T } | { ok: false; error: string; code?: string };
const fail = (error: string, code?: string): { ok: false; error: string; code?: string } => ({ ok: false, error, code });
const pad = (n: number) => String(n).padStart(13, '0');
const INV = 9_999_999_999_999;

export interface TaskEvent {
  key: string;
  at: number;
  type: string;
  data: Record<string, unknown>;
}

export interface NewTask {
  idempotencyKey: string;
  userId: string;
  conversationId: string;
  deviceId: string;
  workspaceRoot: string;
  cwd?: string;
  executionMode: Task['executionMode'];
  command: string;
  commandClasses: Task['commandClasses'];
  actionSummary: string;
  timeoutMs?: number;
}

export class TaskStore {
  constructor(private db: DurableStore, private now: () => number = Date.now) {}

  private async readTask(id: string): Promise<Res<{ task: Task; token: number } | null>> {
    const g = await this.db.get('task/' + id);
    if (!g.ok) return fail(g.error);
    if (!g.value) return { ok: true, value: null };
    try { return { ok: true, value: { task: JSON.parse(g.value.value) as Task, token: g.value.updatedAt } }; } catch { return fail('A stored task is unreadable.', 'corrupt'); }
  }
  async getTask(id: string): Promise<Res<Task | null>> {
    const r = await this.readTask(id);
    return r.ok ? { ok: true, value: r.value ? r.value.task : null } : r;
  }

  /** Creates a task, or returns the existing one when the idempotency key was used before (a retried request never makes two tasks). */
  async createTask(n: NewTask): Promise<Res<{ task: Task; created: boolean }>> {
    if (!/^[A-Za-z0-9_.:-]{8,100}$/.test(n.idempotencyKey)) return fail('Bad idempotency key.', 'bad_key');
    const taskId = newId('tsk');
    const claim = await this.db.putNew('idem/' + n.idempotencyKey, taskId);
    if (!claim.ok) return fail(claim.error);
    if (!claim.value.created) {
      const old = await this.db.get('idem/' + n.idempotencyKey);
      if (!old.ok) return fail(old.error);
      const t = old.value ? await this.getTask(old.value.value) : null;
      if (t && t.ok && t.value) return { ok: true, value: { task: t.value, created: false } };
      return fail('The idempotency key exists but its task is missing.', 'orphan_key');
    }
    const at = this.now();
    const task: Task = {
      taskId, idempotencyKey: n.idempotencyKey, userId: n.userId, conversationId: n.conversationId, deviceId: n.deviceId, workspaceRoot: n.workspaceRoot, cwd: n.cwd ?? '.',
      executionMode: n.executionMode, command: redactSecrets(n.command), commandClasses: n.commandClasses, actionSummary: n.actionSummary.slice(0, 300), state: 'awaiting_approval',
      createdAt: at, updatedAt: at, approvalId: null, approvalExpiresAt: null, jobId: null, timeoutMs: n.timeoutMs ?? 600_000, attempts: 0, result: null, note: null,
    };
    const put = await this.db.putNew('task/' + taskId, JSON.stringify(task));
    if (!put.ok) return fail(put.error);
    await this.db.putNew('tidx/' + pad(INV - at) + '-' + taskId, taskId);
    await this.event(taskId, 'task.created', { state: task.state });
    return { ok: true, value: { task, created: true } };
  }

  /** Read-modify-write with compare-and-swap, retried when another request changed the task in between. */
  async update(id: string, fn: (t: Task) => Task | { error: string; code?: string }): Promise<Res<Task>> {
    for (let i = 0; i < 6; i++) {
      const cur = await this.readTask(id);
      if (!cur.ok) return cur;
      if (!cur.value) return fail('No such task.', 'not_found');
      const next = fn(structuredClone(cur.value.task));
      if ('error' in next) return fail(next.error, next.code);
      next.updatedAt = this.now();
      const w = await this.db.cas('task/' + id, JSON.stringify(next), cur.value.token);
      if (!w.ok) return fail(w.error);
      if (w.value.swapped) return { ok: true, value: next };
    }
    return fail('The task is being changed by another request. Try again.', 'conflict');
  }

  /** Moves a task to a new state if the state machine allows it; otherwise reports why (the caller decides whether that matters). */
  async transition(id: string, to: TaskState, patch: Partial<Task> = {}, reason = ''): Promise<Res<Task>> {
    let from: TaskState | null = null;
    const r = await this.update(id, (t) => {
      if (!canMove(t.state, to)) return { error: 'A ' + t.state + ' task cannot become ' + to + '.', code: 'bad_transition' };
      from = t.state;
      return { ...t, ...patch, state: to };
    });
    if (r.ok) await this.event(id, 'task.' + to, { from, to, reason });
    return r;
  }

  async event(taskId: string, type: string, data: Record<string, unknown> = {}): Promise<void> {
    const at = this.now();
    await this.db.putNew('tev/' + taskId + '/' + pad(at) + '-' + newId('e').slice(2, 8), JSON.stringify({ at, type, data: JSON.parse(redactSecrets(JSON.stringify(data))) }));
  }
  async events(taskId: string, limit = 100): Promise<Res<TaskEvent[]>> {
    const l = await this.db.list('tev/' + taskId + '/', limit);
    if (!l.ok) return fail(l.error);
    const out: TaskEvent[] = [];
    for (const k of l.value) {
      const g = await this.db.get(k.key);
      if (g.ok && g.value) { try { const v = JSON.parse(g.value.value); out.push({ key: k.key, at: v.at, type: v.type, data: v.data }); } catch { /* skip a broken line */ } }
    }
    return { ok: true, value: out };
  }

  /** Newest first. */
  async listTasks(limit = 20): Promise<Res<Task[]>> {
    const l = await this.db.list('tidx/', Math.min(limit, 100));
    if (!l.ok) return fail(l.error);
    const out: Task[] = [];
    for (const k of l.value) {
      const idx = await this.db.get(k.key);
      if (!idx.ok || !idx.value) continue;
      const t = await this.getTask(idx.value.value);
      if (t.ok && t.value) out.push(t.value);
    }
    return { ok: true, value: out };
  }

  /** True the first time an event id is seen, false for a duplicate delivery. */
  async firstDelivery(eventId: string): Promise<Res<boolean>> {
    const r = await this.db.putNew('cb/' + eventId, String(this.now()));
    return r.ok ? { ok: true, value: r.value.created } : fail(r.error);
  }

  async forgetDelivery(eventId: string): Promise<void> {
    await this.db.delete('cb/' + eventId);
  }

  // ---- devices ---------------------------------------------------------------------------------------------------
  async heartbeat(deviceId: string, info: { runnerVersion?: string; busy?: boolean; activeJobId?: string | null }): Promise<Res<Device>> {
    const dev: Device = { deviceId, lastSeen: this.now(), runnerVersion: String(info.runnerVersion ?? '').slice(0, 20), busy: !!info.busy, activeJobId: info.activeJobId ?? null };
    const w = await this.db.put('dev/' + deviceId, JSON.stringify(dev));
    return w.ok ? { ok: true, value: dev } : fail(w.error);
  }
  async device(deviceId: string): Promise<Res<Device | null>> {
    const g = await this.db.get('dev/' + deviceId);
    if (!g.ok) return fail(g.error);
    try { return { ok: true, value: g.value ? (JSON.parse(g.value.value) as Device) : null }; } catch { return fail('A stored device is unreadable.'); }
  }
}

export interface Device {
  deviceId: string;
  lastSeen: number;
  runnerVersion: string;
  busy: boolean;
  activeJobId: string | null;
}
/** A device counts as online only while its heartbeat is recent (heartbeat every 60 s, so 3 minutes of silence = offline). */
export const HEARTBEAT_WINDOW_MS = 3 * 60_000;
export const isOnline = (d: Device | null, now = Date.now()) => !!d && now - d.lastSeen <= HEARTBEAT_WINDOW_MS;
