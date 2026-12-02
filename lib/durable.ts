import { driveConfigured, driveDelete, driveGet, drivePut } from './drive';
import { hydrateQuotaLedger, setQuotaStore, type LedgerEntry, type QuotaStore } from './failover';
import { configureTaskStore, type TaskStore } from './tasks/store';
import type { TaskRecord } from './tasks/types';

/**
 * Server-side durable storage backed by the app's existing Google Drive connection
 * (free, already configured via Connectors). Without it, the honest fallbacks are the
 * in-memory stores plus device-side snapshots; nothing pretends to be durable.
 */

const QUOTA_KEY = 'system/model-ledger';
const TASK_PREFIX = 'tasks/t/';
const TASK_INDEX_KEY = 'tasks/index';

const withTimeout = async <T>(p: Promise<T>, ms: number): Promise<T> => {
  return await Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Durable storage timed out.')), ms))]);
};

export class DriveQuotaStore implements QuotaStore {
  async load(): Promise<Record<string, LedgerEntry> | null> {
    if (!driveConfigured()) return null;
    const r = await withTimeout(driveGet(QUOTA_KEY), 2500);
    try {
      return r ? (JSON.parse(r.value) as Record<string, LedgerEntry>) : null;
    } catch {
      return null;
    }
  }

  async save(entries: Record<string, LedgerEntry>): Promise<void> {
    if (!driveConfigured()) return;
    await withTimeout(drivePut(QUOTA_KEY, JSON.stringify(entries), Date.now()), 2500);
  }
}

export class DriveTaskStore implements TaskStore {
  private indexCache: string[] | null = null;

  private async readIndex(): Promise<string[]> {
    if (this.indexCache) return this.indexCache;
    try {
      const r = await withTimeout(driveGet(TASK_INDEX_KEY), 3000);
      const parsed = r ? (JSON.parse(r.value) as { ids?: unknown }) : null;
      this.indexCache = Array.isArray(parsed?.ids) ? (parsed.ids as string[]) : [];
    } catch {
      this.indexCache = [];
    }
    return this.indexCache;
  }

  private async writeIndex(ids: string[]): Promise<void> {
    this.indexCache = ids;
    await withTimeout(drivePut(TASK_INDEX_KEY, JSON.stringify({ ids: ids.slice(0, 500) }), Date.now()), 3000);
  }

  async all(): Promise<TaskRecord[]> {
    const ids = await this.readIndex();
    const out: TaskRecord[] = [];
    for (const id of ids) {
      const t = await this.get(id);
      if (t) out.push(t);
    }
    return out;
  }

  async get(id: string): Promise<TaskRecord | null> {
    if (!driveConfigured()) return null;
    try {
      const r = await withTimeout(driveGet(TASK_PREFIX + id), 3000);
      if (!r) return null;
      return JSON.parse(r.value) as TaskRecord;
    } catch {
      return null;
    }
  }

  async save(record: TaskRecord): Promise<void> {
    if (!driveConfigured()) return;
    await withTimeout(drivePut(TASK_PREFIX + record.id, JSON.stringify(record), Date.now()), 3000);
    const ids = await this.readIndex();
    if (!ids.includes(record.id)) await this.writeIndex([record.id, ...ids]);
  }

  async delete(id: string): Promise<void> {
    if (!driveConfigured()) return;
    try {
      await withTimeout(driveDelete(TASK_PREFIX + id), 3000);
    } catch {
      /* deleting a missing key is fine */
    }
    await this.writeIndex((await this.readIndex()).filter((x) => x !== id));
  }
}

export function durableTaskStoreMode(): 'drive' | 'memory' {
  return driveConfigured() ? 'drive' : 'memory';
}

let configured = false;

/**
 * Installs the Drive-backed stores once per serverless instance when Drive is
 * configured; otherwise the honest in-memory defaults stay active. Called at the
 * top of the API routes that need durable state.
 */
export function configureDurableStores(): void {
  if (configured || !driveConfigured()) return;
  configured = true;
  setQuotaStore(new DriveQuotaStore());
  configureTaskStore(new DriveTaskStore());
  void hydrateQuotaLedger().catch(() => {
    /* non-fatal: in-memory ledger keeps serving */
  });
}
