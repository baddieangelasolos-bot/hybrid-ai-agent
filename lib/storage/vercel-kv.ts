import { StorageAdapter } from './types';

interface VercelKVClient {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, opts?: Record<string, unknown>) => Promise<unknown>;
  del: (key: string) => Promise<unknown>;
  list?: (opts?: { prefix?: string }) => Promise<{ keys: string[] }>;
}

export class VercelKVStorageAdapter implements StorageAdapter {
  private keyPrefix: string;
  private kv: VercelKVClient | null = null;

  constructor(keyPrefix: string = '') {
    this.keyPrefix = keyPrefix;
  }

  private getKey(key: string): string {
    return this.keyPrefix ? `${this.keyPrefix}:${key}` : key;
  }

  private async getKv(): Promise<VercelKVClient | null> {
    if (!this.kv && process.env.VERCEL_KV_URL) {
      try {
        const { kv } = await import('@vercel/kv');
        this.kv = kv as VercelKVClient;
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
      return value ? JSON.parse(value) as T : null;
    } catch (e) {
      console.error(`[storage:vercel-kv] could not load ${key}:`, e instanceof Error ? e.message : e);
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.set(this.getKey(key), JSON.stringify(data));
    } catch (e) {
      console.error(`[storage:vercel-kv] could not save ${key}:`, e instanceof Error ? e.message : e);
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    const client = await this.getKv();
    if (!client) return;
    try {
      await client.del(this.getKey(key));
    } catch (e) {
      console.error(`[storage:vercel-kv] could not delete ${key}:`, e instanceof Error ? e.message : e);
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

  async isConfigured(): Promise<boolean> {
    return Boolean(process.env.VERCEL_KV_URL);
  }

  getType(): string {
    return 'vercel-kv';
  }
}