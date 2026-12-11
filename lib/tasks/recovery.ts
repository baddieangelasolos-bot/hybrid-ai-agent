import type { TaskRecord, TaskStatus } from './types';
import { TaskStore } from './store/task-store';

export interface RecoveryResult {
  recovered: number;
  tasks: TaskRecord[];
}

export class TaskRecovery {
  private store: TaskStore;

  constructor(store?: TaskStore) {
    this.store = store ?? new TaskStore();
  }

  /** Recover all stale leases - mark running tasks with expired leases as queued. */
  recoverStaleLeases(now?: number): RecoveryResult {
    const t = now ?? Date.now();
    const stale = this.store.getStaleLeases(t);
    const recovered: TaskRecord[] = [];
    for (const task of stale) {
      const updated = this.store.update(task.id, {
        status: 'queued',
        workerLeaseOwner: undefined,
        workerLeaseExpiry: undefined,
        lastHeartbeatAt: undefined,
        updatedAt: t,
      });
      if (updated) {
        this.store.addEvent(task.id, 'status_change', 'Task recovered after stale lease', { previousStatus: task.status, recoveredAt: t });
        recovered.push(updated);
      }
    }
    return { recovered: recovered.length, tasks: recovered };
  }

  /** Recover interrupted tasks - tasks that were running but have no valid lease. */
  recoverInterrupted(now?: number): RecoveryResult {
    const t = now ?? Date.now();
    const all = this.store.listAll();
    const interrupted = all.filter(
      (task) =>
        (task.status === 'running' || task.status === 'retrying') &&
        (!task.workerLeaseExpiry || task.workerLeaseExpiry < t)
    );
    const recovered: TaskRecord[] = [];
    for (const task of interrupted) {
      const updated = this.store.update(task.id, {
        status: 'interrupted' as TaskStatus,
        workerLeaseOwner: undefined,
        workerLeaseExpiry: undefined,
        updatedAt: t,
      });
      if (updated) {
        this.store.addEvent(task.id, 'status_change', 'Task marked interrupted', { previousStatus: task.status, recoveredAt: t });
        recovered.push(updated);
      }
    }
    return { recovered: recovered.length, tasks: recovered };
  }

  /** Get a recovery summary for a user. */
  getRecoverySummary(userId: string): {
    total: number;
    interrupted: number;
    stale: number;
    recoverable: number;
  } {
    const tasks = this.store.listByUser(userId);
    const now = Date.now();
    const interrupted = tasks.filter((t) => t.status === 'interrupted').length;
    const stale = tasks.filter(
      (t) =>
        (t.status === 'running' || t.status === 'retrying') &&
        (!t.workerLeaseExpiry || t.workerLeaseExpiry < now)
    ).length;
    return {
      total: tasks.length,
      interrupted,
      stale,
      recoverable: interrupted + stale,
    };
  }

  /** Attempt full recovery: recover stale leases, then mark unrecoverable as failed. */
  async fullRecovery(now?: number): Promise<RecoveryResult> {
    const stale = this.recoverStaleLeases(now);
    const interrupted = this.recoverInterrupted(now);
    return {
      recovered: stale.recovered + interrupted.recovered,
      tasks: [...stale.tasks, ...interrupted.tasks],
    };
  }
}

export const defaultTaskRecovery = new TaskRecovery();
