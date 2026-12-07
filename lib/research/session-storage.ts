import { SearchResult } from './providers';

export interface ResearchCitation {
  id: string;
  url: string;
  title: string;
  snippet: string;
  source: string;
  timestamp: number;
}

export interface ResearchSession {
  id: string;
  userId: string;
  query: string;
  subQueries: string[];
  status: 'pending' | 'searching' | 'reading' | 'synthesizing' | 'completed' | 'failed';
  results: SearchResult[];
  citations: ResearchCitation[];
  synthesizedAnswer?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ResearchSessionSnapshot {
  savedAt: number;
  sessions: ResearchSession[];
  version: number;
}

export interface ResearchSessionStorageAdapter {
  load(): Promise<ResearchSessionSnapshot | null>;
  save(snapshot: ResearchSessionSnapshot): Promise<void>;
  isConfigured(): boolean;
  getType(): string;
}

export class NoopStorageAdapter implements ResearchSessionStorageAdapter {
  async load(): Promise<ResearchSessionSnapshot | null> {
    return null;
  }
  async save(_snapshot: ResearchSessionSnapshot): Promise<void> {}
  isConfigured(): boolean {
    return false;
  }
  getType(): string {
    return 'memory';
  }
}

export class DriveStorageAdapter implements ResearchSessionStorageAdapter {
  private key: string;
  private lastSnapshotTime: number = 0;
  private loadedAt: number = 0;
  private readonly refreshMs = 2000;
  private configured: boolean | null = null;

  constructor(key: string = 'research/sessions') {
    this.key = key;
  }

  async load(): Promise<ResearchSessionSnapshot | null> {
    const { driveConfigured, driveGet, DriveError } = await import('../drive');
    if (!driveConfigured()) return null;
    if (Date.now() - this.loadedAt < this.refreshMs) return null;

    try {
      const { value, updatedAt } = await driveGet(this.key);
      this.loadedAt = Date.now();
      if (updatedAt && updatedAt <= this.lastSnapshotTime) return null;
      const snapshot = JSON.parse(value) as ResearchSessionSnapshot;
      this.lastSnapshotTime = updatedAt || 0;
      return snapshot;
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        this.loadedAt = Date.now();
        return null;
      }
      console.error('[research:drive] could not load:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save(snapshot: ResearchSessionSnapshot): Promise<void> {
    const { driveConfigured, drivePut, DriveError } = await import('../drive');
    if (!driveConfigured()) return;
    try {
      await drivePut(this.key, JSON.stringify(snapshot), snapshot.savedAt);
      this.lastSnapshotTime = snapshot.savedAt;
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        await drivePut(this.key, JSON.stringify(snapshot), snapshot.savedAt);
        this.lastSnapshotTime = snapshot.savedAt;
      } else {
        console.error('[research:drive] could not save:', e instanceof Error ? e.message : e);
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

export class KvStorageAdapter implements ResearchSessionStorageAdapter {
  private key: string;
  private kv: { get: (k: string) => Promise<string | null>; set: (k: string, v: string, opts?: Record<string, unknown>) => Promise<unknown>; del: (k: string) => Promise<unknown> } | null = null;
  private lastSnapshotTime: number = 0;

  constructor(key: string = 'research/sessions') {
    this.key = key;
  }

  private async getKv() {
    if (!this.kv && process.env.VERCEL_KV_URL) {
      try {
        const { kv } = await import('@vercel/kv');
        this.kv = kv;
      } catch {
      }
    }
    return this.kv;
  }

  async load(): Promise<ResearchSessionSnapshot | null> {
    const client = await this.getKv();
    if (!client) return null;
    try {
      const value = await client.get(this.key);
      if (!value) return null;
      const snapshot = JSON.parse(value) as ResearchSessionSnapshot;
      this.lastSnapshotTime = snapshot.savedAt || 0;
      return snapshot;
    } catch (e) {
      console.error('[research:kv] could not load:', e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save(snapshot: ResearchSessionSnapshot): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.set(this.key, JSON.stringify(snapshot));
      this.lastSnapshotTime = snapshot.savedAt || 0;
    } catch (e) {
      console.error('[research:kv] could not save:', e instanceof Error ? e.message : e);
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

export async function getResearchSessionStorageAdapter(): Promise<ResearchSessionStorageAdapter> {
  const driveAdapter = new DriveStorageAdapter();
  if (driveAdapter.isConfigured()) {
    console.log('[research] Using Google Drive for persistence');
    return driveAdapter;
  }
  const kvAdapter = new KvStorageAdapter();
  if (kvAdapter.isConfigured()) {
    console.log('[research] Using Vercel KV for persistence');
    return kvAdapter;
  }
  console.log('[research] No persistent storage configured, using in-memory only');
  return new NoopStorageAdapter();
}