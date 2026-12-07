import { type Settings } from './settings';
import type { UserProfile } from './profile';
import { runMigrations } from './migrations';

/**
 * Storage Adapter Interface - Abstracts persistence for all app data.
 * Supports Google Drive (primary), Vercel KV (fallback), local filesystem (dev), IndexedDB (client).
 */

export interface StorageAdapter {
  /** Load data, returns null if not found */
  load<T>(key: string): Promise<T | null>;
  /** Save data */
  save<T>(key: string, data: T): Promise<void>;
  /** Delete data */
  delete(key: string): Promise<void>;
  /** List all keys with optional prefix */
  list(prefix?: string): Promise<string[]>;
  /** Check if storage is configured */
  isConfigured(): Promise<boolean>;
  /** Get storage type name for logging */
  getType(): string;
}

/** No-op adapter for when no persistence is configured */
export class NoopStorageAdapter implements StorageAdapter {
  async load<T>(_key: string): Promise<T | null> { return null; }
  async save<T>(_key: string, _data: T): Promise<void> {}
  async delete(_key: string): Promise<void> {}
  async list(_prefix?: string): Promise<string[]> { return []; }
  async isConfigured(): Promise<boolean> { return false; }
  getType(): string { return 'memory'; }
}

/** Google Drive adapter (existing implementation) */
export class DriveStorageAdapter implements StorageAdapter {
  private keyPrefix: string;
  private lastSnapshotTime: number = 0;
  private loadedAt: number = 0;
  private readonly refreshMs = 2000;
  private configured: boolean | null = null;

  constructor(keyPrefix: string = '') {
    this.keyPrefix = keyPrefix;
  }

  private getKey(key: string): string {
    return this.keyPrefix ? `${this.keyPrefix}/${key}` : key;
  }

  async load<T>(key: string): Promise<T | null> {
    const { driveConfigured, driveGet, DriveError } = await import('./drive');
    if (!driveConfigured()) return null;
    if (Date.now() - this.loadedAt < this.refreshMs) return null;

    try {
      const { value, updatedAt } = await driveGet(this.getKey(key));
      this.loadedAt = Date.now();
      if (updatedAt && updatedAt <= this.lastSnapshotTime) return null;
      const data = JSON.parse(value) as T;
      this.lastSnapshotTime = updatedAt || 0;
      return data;
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        this.loadedAt = Date.now();
        return null;
      }
      console.error(`[storage:drive] could not load ${key}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const { driveConfigured, drivePut, DriveError } = await import('./drive');
    if (!driveConfigured()) return;
    try {
      await drivePut(this.getKey(key), JSON.stringify(data), Date.now());
      this.lastSnapshotTime = Date.now();
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        await drivePut(this.getKey(key), JSON.stringify(data), Date.now());
        this.lastSnapshotTime = Date.now();
      } else {
        console.error(`[storage:drive] could not save ${key}:`, e instanceof Error ? e.message : e);
        throw e;
      }
    }
  }

  async delete(key: string): Promise<void> {
    const { driveConfigured, driveDelete, DriveError } = await import('./drive');
    if (!driveConfigured()) return;
    try {
      await driveDelete(this.getKey(key));
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not-found') {
        return;
      }
      console.error(`[storage:drive] could not delete ${key}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  }

  async list(prefix?: string): Promise<string[]> {
    const { driveConfigured, driveList } = await import('./drive');
    if (!driveConfigured()) return [];
    try {
      const items = await driveList(this.getKey(prefix || ''));
      return items.map(item => item.key.replace(this.getKey(''), ''));
    } catch {
      return [];
    }
  }

  async isConfigured(): Promise<boolean> {
    if (this.configured !== null) return this.configured;
    try {
      const { driveConfigured } = await import('./drive');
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
export class KvStorageAdapter implements StorageAdapter {
  private keyPrefix: string;
  private kv: { 
    get: (k: string) => Promise<string | null>; 
    set: (k: string, v: string, opts?: Record<string, unknown>) => Promise<unknown>; 
    del: (k: string) => Promise<unknown>;
    list?: (opts?: { prefix?: string }) => Promise<{ keys: string[] }>;
  } | null = null;

  constructor(keyPrefix: string = '') {
    this.keyPrefix = keyPrefix;
  }

  private getKey(key: string): string {
    return this.keyPrefix ? `${this.keyPrefix}:${key}` : key;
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

  async load<T>(key: string): Promise<T | null> {
    const client = await this.getKv();
    if (!client) return null;
    try {
      const value = await client.get(this.getKey(key));
      return value ? JSON.parse(value) : null;
    } catch (e) {
      console.error(`[storage:kv] could not load ${key}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.set(this.getKey(key), JSON.stringify(data));
    } catch (e) {
      console.error(`[storage:kv] could not save ${key}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.del(this.getKey(key));
    } catch (e) {
      console.error(`[storage:kv] could not delete ${key}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  }

  async list(prefix?: string): Promise<string[]> {
    const client = await this.getKv();
    if (!client || !client.list) return [];
    try {
      const result = await client.list({ prefix: this.getKey(prefix || '') });
      return result.keys.map(k => k.replace(this.getKey(''), ''));
    } catch {
      return [];
    }
  }

  isConfigured(): Promise<boolean> {
    return Promise.resolve(Boolean(process.env.VERCEL_KV_URL));
  }

  getType(): string {
    return 'vercel-kv';
  }
}

/** IndexedDB adapter (client-side) */
export class IndexedDBStorageAdapter implements StorageAdapter {
  private dbName: string;
  private storeName: string;
  private db: IDBDatabase | null = null;

  constructor(dbName: string = 'hybrid-ai-agent', storeName: string = 'data') {
    this.dbName = dbName;
    this.storeName = storeName;
  }

  private async getDB(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        reject(new Error('IndexedDB not available'));
        return;
      }
      
      const request = window.indexedDB.open(this.dbName, 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve(this.db);
      };
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName);
        }
      };
    });
  }

  private getStore(mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore> {
    return this.getDB().then(db => 
      db.transaction(this.storeName, mode).objectStore(this.storeName)
    );
  }

  async load<T>(key: string): Promise<T | null> {
    try {
      const store = await this.getStore('readonly');
      return new Promise((resolve, reject) => {
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result as T | null);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const store = await this.getStore('readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put(data, key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async delete(key: string): Promise<void> {
    const store = await this.getStore('readwrite');
    return new Promise((resolve, reject) => {
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async list(prefix?: string): Promise<string[]> {
    try {
      const store = await this.getStore('readonly');
      return new Promise((resolve, reject) => {
        const request = store.getAllKeys();
        request.onsuccess = () => {
          const keys = request.result as string[];
          const filtered = prefix ? keys.filter(k => k.startsWith(prefix!)) : keys;
          resolve(filtered);
        };
        request.onerror = () => reject(request.error);
      });
    } catch {
      return [];
    }
  }

  isConfigured(): Promise<boolean> {
    return Promise.resolve(typeof window !== 'undefined' && 'indexedDB' in window);
  }

  getType(): string {
    return 'indexeddb';
  }
}

/** Local filesystem adapter (Node.js - for local development) */
export class FileSystemStorageAdapter implements StorageAdapter {
  private basePath: string;
  private fs: typeof import('fs/promises') | null = null;
  private path: typeof import('path') | null = null;

  constructor(basePath: string = './data') {
    this.basePath = basePath;
  }

  private async getFs() {
    if (!this.fs) {
      this.fs = await import('fs/promises');
      this.path = await import('path');
    }
    return { fs: this.fs!, path: this.path! };
  }

  private async getPath(key: string): Promise<string> {
    const { path } = await this.getFs();
    return path.join(this.basePath, `${key}.json`);
  }

  async load<T>(key: string): Promise<T | null> {
    try {
      const { fs, path } = await this.getFs();
      const filePath = await this.getPath(key);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      console.error(`[storage:fs] could not load ${key}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const { fs, path } = await this.getFs();
    const filePath = await this.getPath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  async delete(key: string): Promise<void> {
    try {
      const { fs, path } = await this.getFs();
      const filePath = await this.getPath(key);
      await fs.unlink(filePath);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
  }

  async list(prefix?: string): Promise<string[]> {
    try {
      const { fs, path } = await this.getFs();
      const dirPath = path.join(this.basePath, prefix || '');
      await fs.mkdir(dirPath, { recursive: true });
      const files = await fs.readdir(dirPath);
      return files
        .filter(f => f.endsWith('.json'))
        .map(f => f.slice(0, -5));
    } catch {
      return [];
    }
  }

  isConfigured(): Promise<boolean> {
    return Promise.resolve(Boolean(typeof process !== 'undefined' && process.versions?.node));
  }

  getType(): string {
    return 'filesystem';
  }
}

/** Factory to get the best available storage adapter */
export async function getStorageAdapter(keyPrefix: string = ''): Promise<StorageAdapter> {
  // Priority: Google Drive > Vercel KV > IndexedDB > FileSystem > Memory
  const driveAdapter = new DriveStorageAdapter(keyPrefix);
  if (await driveAdapter.isConfigured()) {
    console.log('[storage] Using Google Drive for persistence');
    await runMigrations(driveAdapter);
    return driveAdapter;
  }
  
  const kvAdapter = new KvStorageAdapter(keyPrefix);
  if (await kvAdapter.isConfigured()) {
    console.log('[storage] Using Vercel KV for persistence');
    await runMigrations(kvAdapter);
    return kvAdapter;
  }
  
  const idbAdapter = new IndexedDBStorageAdapter();
  if (await idbAdapter.isConfigured()) {
    console.log('[storage] Using IndexedDB for persistence');
    await runMigrations(idbAdapter);
    return idbAdapter;
  }
  
  const fsAdapter = new FileSystemStorageAdapter();
  if (await fsAdapter.isConfigured()) {
    console.log('[storage] Using local filesystem for persistence');
    await runMigrations(fsAdapter);
    return fsAdapter;
  }
  
  console.log('[storage] No persistent storage configured, using in-memory only');
  return new NoopStorageAdapter();
}