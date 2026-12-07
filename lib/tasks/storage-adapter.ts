/**
 * Task Storage Adapter - Abstracts persistence for task engine.
 * Supports Google Drive (primary) and Vercel KV (fallback) backends.
 */

import { TaskRecord, TaskEvent, TaskArtifact } from './types';

export interface TaskSnapshot {
  savedAt: number;
  tasks: TaskRecord[];
  events: Record<string, TaskEvent[]>;
  artifacts: Record<string, TaskArtifact[]>;
  version: number;
}

export interface TaskStorageAdapter {
  /** Load snapshot, returns null if not found */
  load(): Promise<TaskSnapshot | null>;
  /** Save snapshot */
  save(snapshot: TaskSnapshot): Promise<void>;
  /** Check if storage is configured */
  isConfigured(): boolean;
  /** Get storage type name for logging */
  getType(): string;
}

/** No-op adapter for when no persistence is configured */
export class NoopStorageAdapter implements TaskStorageAdapter {
  async load(): Promise<TaskSnapshot | null> {
    return null;
  }
  async save(_snapshot: TaskSnapshot): Promise<void> {}
  isConfigured(): boolean {
    return false;
  }
  getType(): string {
    return 'memory';
  }
}

/** Google Drive adapter (existing implementation) */
export class DriveStorageAdapter implements TaskStorageAdapter {
  private key: string;
  private lastSnapshotTime: number = 0;
  private loadedAt: number = 0;
  private readonly refreshMs = 2000;
  private configured: boolean | null = null;

  constructor(key: string = 'tasks/snapshot') {
    this.key = key;
  }

  async load(): Promise<TaskSnapshot | null> {
    const { driveConfigured, driveGet, DriveError } = await import('../drive');
    if (!driveConfigured()) return null;
    if (Date.now() - this.loadedAt < this.refreshMs) return null;

    try {
      const { value, updatedAt } = await driveGet(this.key);
      this.loadedAt = Date.now();
      if (updatedAt && updatedAt <= this.lastSnapshotTime) return null;
      const snapshot = JSON.parse(value) as TaskSnapshot;
      this.lastSnapshotTime = updatedAt || 0;
      return snapshot;
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        this.loadedAt = Date.now();
        return null;
      }
      console.error('[tasks:drive] could not load:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save(snapshot: TaskSnapshot): Promise<void> {
    const { driveConfigured, drivePut, DriveError } = await import('../drive');
    if (!driveConfigured()) return;
    try {
      await drivePut(this.key, JSON.stringify(snapshot), snapshot.savedAt);
      this.lastSnapshotTime = snapshot.savedAt;
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        // retry once
        await drivePut(this.key, JSON.stringify(snapshot), snapshot.savedAt);
        this.lastSnapshotTime = snapshot.savedAt;
      } else {
        console.error('[tasks:drive] could not save:', e instanceof Error ? e.message : e);
        throw e;
      }
    }
  }

  isConfigured(): boolean {
    if (this.configured !== null) return this.configured;
    try {
      const { driveConfigured } = require('../drive');
      this.configured = driveConfigured();
    } catch {
      this.configured = false;
    }
    return this.configured ?? false;
  }

  getType(): string {
    return 'google-drive';
  }
}

/** Vercel KV adapter (serverless-friendly fallback) */
export class KvStorageAdapter implements TaskStorageAdapter {
  private key: string;
  private kv: { get: (k: string) => Promise<string | null>; set: (k: string, v: string, opts?: Record<string, unknown>) => Promise<unknown>; del: (k: string) => Promise<unknown> } | null = null;
  private lastSnapshotTime: number = 0;

  constructor(key: string = 'tasks/snapshot') {
    this.key = key;
  }

  private async getKv() {
    if (!this.kv && process.env.VERCEL_KV_URL) {
      try {
        const { kv } = await import('@vercel/kv');
        this.kv = kv;
      } catch {
        // not available
      }
    }
    return this.kv;
  }

  async load(): Promise<TaskSnapshot | null> {
    const client = await this.getKv();
    if (!client) return null;
    try {
      const value = await client.get(this.key);
      if (!value) return null;
      const snapshot = JSON.parse(value) as TaskSnapshot;
      this.lastSnapshotTime = snapshot.savedAt || 0;
      return snapshot;
    } catch (e) {
      console.error('[tasks:kv] could not load:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save(snapshot: TaskSnapshot): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.set(this.key, JSON.stringify(snapshot));
      this.lastSnapshotTime = snapshot.savedAt || 0;
    } catch (e) {
      console.error('[tasks:kv] could not save:', e instanceof Error ? e.message : e);
      throw e;
    }
  }

  isConfigured(): boolean {
    return Boolean(process.env.VERCEL_KV_URL);
  }

  getType(): string {
    return 'vercel-kv';
  }
}

/** Factory to get the best available storage adapter */
export async function getTaskStorageAdapter(): Promise<TaskStorageAdapter> {
  // Priority: Google Drive > Vercel KV > Memory
  const driveAdapter = new DriveStorageAdapter();
  if (driveAdapter.isConfigured()) {
    console.log('[tasks] Using Google Drive for persistence');
    return driveAdapter;
  }
  const kvAdapter = new KvStorageAdapter();
  if (kvAdapter.isConfigured()) {
    console.log('[tasks] Using Vercel KV for persistence');
    return kvAdapter;
  }
  console.log('[tasks] No persistent storage configured, using in-memory only');
  return new NoopStorageAdapter();
}