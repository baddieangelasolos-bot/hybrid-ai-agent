import { StorageAdapter, StorageEntry, LocalBackend } from './types';

export class InMemoryStorageAdapter implements StorageAdapter {
  private map = new Map<string, StorageEntry>();

  async load<T>(key: string): Promise<T | null> {
    const entry = this.map.get(key);
    if (!entry || entry.deleted) return null;
    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async save<T>(key: string, data: T): Promise<void> {
    const entry: StorageEntry = {
      key,
      value: JSON.stringify(data),
      updatedAt: Date.now(),
      dirty: true,
      deleted: false,
    };
    this.map.set(key, entry);
  }

  async delete(key: string): Promise<void> {
    const entry: StorageEntry = {
      key,
      value: 'null',
      updatedAt: Date.now(),
      dirty: true,
      deleted: true,
    };
    this.map.set(key, entry);
  }

  async list(prefix?: string): Promise<string[]> {
    const keys: string[] = [];
    for (const [key, entry] of this.map) {
      if (!entry.deleted && (!prefix || key.startsWith(prefix))) {
        keys.push(key);
      }
    }
    return keys.sort();
  }

  async isConfigured(): Promise<boolean> {
    return true;
  }

  getType(): string {
    return 'memory';
  }

  getBackend(): LocalBackend {
    return {
      get: async (key) => this.map.get(key),
      put: async (doc) => { this.map.set(doc.key, doc); },
      remove: async (key) => { this.map.delete(key); },
      all: async () => [...this.map.values()],
    };
  }
}

export function memoryBackend(): LocalBackend {
  const adapter = new InMemoryStorageAdapter();
  return adapter.getBackend();
}