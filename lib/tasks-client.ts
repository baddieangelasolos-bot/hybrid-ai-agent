'use client';

import { storage } from './storage';
import type { TaskRecord, TaskStatus } from './tasks/types';

const SNAPSHOT_KEY = 'tasks/snapshot';

export interface TaskListResult {
  tasks: TaskRecord[];
  error: string | null;
}

async function api<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T | null; message: string | null }> {
  try {
    const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const d = data as { ok?: boolean; message?: string } | null;
    return { ok: res.ok && (d?.ok ?? true), status: res.status, data: data as T, message: res.ok ? null : (d?.message ?? 'Request failed (' + res.status + ').') };
  } catch (e) {
    return { ok: false, status: 0, data: null, message: e instanceof Error ? e.message : 'Network error.' };
  }
}

export async function fetchTasks(showArchived = false): Promise<TaskListResult> {
  const r = await api<{ tasks: TaskRecord[] }>(showArchived ? '/api/tasks?archived=1' : '/api/tasks');
  if (!r.ok || !r.data) return { tasks: [], error: r.message };
  void persistSnapshot(r.data.tasks);
  return { tasks: r.data.tasks ?? [], error: null };
}

export async function createTask(input: { type: string; title: string; request: string; idempotencyKey?: string }): Promise<{ ok: boolean; task?: TaskRecord; duplicate?: boolean; message: string | null }> {
  const r = await api<{ task: TaskRecord; duplicate: boolean }>('/api/tasks', { method: 'POST', body: JSON.stringify(input) });
  return { ok: r.ok, task: r.data?.task, duplicate: r.data?.duplicate, message: r.message };
}

export async function taskAction(id: string, action: string, detail?: string): Promise<{ ok: boolean; task?: TaskRecord; message: string | null }> {
  const r = await api<{ task: TaskRecord }>('/api/tasks/' + id, { method: 'PATCH', body: JSON.stringify({ action, detail }) });
  return { ok: r.ok, task: r.data?.task, message: r.message };
}

export async function runWorkerTick(): Promise<{ ok: boolean; recovered: string[]; ran: { id: string; ok: boolean }[]; message: string | null }> {
  const r = await api<{ recovered: string[]; ran: { id: string; ok: boolean }[] }>('/api/tasks/worker', { method: 'POST' });
  return { ok: r.ok, recovered: r.data?.recovered ?? [], ran: r.data?.ran ?? [], message: r.message };
}

/** Serverless instances are ephemeral; the durable copy of task records lives in the app's storage. */
export async function persistSnapshot(tasks: TaskRecord[]): Promise<void> {
  if (tasks.length === 0) return;
  await storage.save(SNAPSHOT_KEY, { version: 1, savedAt: Date.now(), tasks });
}

async function loadSnapshot(): Promise<{ version: number; tasks: TaskRecord[] } | null> {
  const r = await storage.load<{ version: number; tasks: TaskRecord[] }>(SNAPSHOT_KEY);
  return r.value ?? null;
}

/**
 * Restore path after a cold start: when the server has no tasks but the device kept a
 * snapshot, push it back before the list is shown. Newer server records are never
 * overwritten (the restore endpoint checks updatedAt).
 */
export async function restoreIfEmpty(serverTasks: TaskRecord[]): Promise<number> {
  if (serverTasks.length > 0) return 0;
  const snap = await loadSnapshot();
  if (!snap || !Array.isArray(snap.tasks) || snap.tasks.length === 0) return 0;
  const r = await api<{ restored: number }>('/api/tasks/snapshot', { method: 'POST', body: JSON.stringify(snap) });
  return r.ok ? (r.data?.restored ?? 0) : 0;
}

/* ------------------------------- notifications ------------------------------ */

export interface NotificationItem {
  id: string;
  key: string;
  kind: 'task-completed' | 'task-failed' | 'task-approval' | 'task-paused' | 'info';
  title: string;
  body: string;
  at: number;
  read: boolean;
  taskId?: string;
}

const NOTIFY_KEY = 'notify/items';

export async function loadNotifications(): Promise<NotificationItem[]> {
  const r = await storage.load<NotificationItem[]>(NOTIFY_KEY);
  return Array.isArray(r.value) ? r.value : [];
}

/** Idempotent by key: the same event never creates a duplicate notification. */
export async function addNotification(item: Omit<NotificationItem, 'id' | 'at' | 'read'>): Promise<NotificationItem[]> {
  const items = await loadNotifications();
  if (items.some((n) => n.key === item.key)) return items;
  const next = [{ ...item, id: crypto.randomUUID(), at: Date.now(), read: false }, ...items].slice(0, 100);
  await storage.save(NOTIFY_KEY, next);
  return next;
}

export async function markNotificationsRead(): Promise<NotificationItem[]> {
  const items = (await loadNotifications()).map((n) => ({ ...n, read: true }));
  await storage.save(NOTIFY_KEY, items);
  return items;
}

/** Turns task state changes into notifications; each (task,status) pair notifies once. */
export function notificationsForTransition(previous: TaskRecord | undefined, current: TaskRecord): Omit<NotificationItem, 'id' | 'at' | 'read'> | null {
  if (!previous) return null;
  if (previous.status === current.status) return null;
  const key = 'task:' + current.id + ':' + current.status;
  if (current.status === 'completed') return { key, kind: 'task-completed', title: 'Task completed', body: current.resultSummary ?? current.title, taskId: current.id };
  if (current.status === 'failed') return { key, kind: 'task-failed', title: 'Task failed', body: current.userMessage ?? current.title, taskId: current.id };
  if (current.status === 'waiting_approval') return { key, kind: 'task-approval', title: 'Approval needed', body: current.title, taskId: current.id };
  if (current.status === 'paused') return { key, kind: 'task-paused', title: 'Task paused', body: current.title, taskId: current.id };
  return null;
}

export const ACTIVE_TASK_STATUSES: TaskStatus[] = ['queued', 'planning', 'running', 'retrying'];
