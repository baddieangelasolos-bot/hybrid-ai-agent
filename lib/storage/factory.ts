import { StorageAdapter } from './types';
import { InMemoryStorageAdapter } from './memory';
import { VercelKVStorageAdapter } from './vercel-kv';
import { FileSystemStorageAdapter } from './filesystem';

export interface CreateStorageAdapterOptions {
  keyPrefix?: string;
  basePath?: string;
  prefer?: ('drive' | 'vercel-kv' | 'filesystem' | 'memory')[];
}

export async function createStorageAdapter(options: CreateStorageAdapterOptions = {}): Promise<StorageAdapter> {
  const { keyPrefix = '', basePath = './data', prefer = ['drive', 'vercel-kv', 'filesystem', 'memory'] } = options;

  // Check if we're in a browser environment
  const isBrowser = typeof window !== 'undefined';

  // Priority order based on preferences
  for (const preference of prefer) {
    switch (preference) {
      case 'drive':
        // Drive adapter would be implemented separately if needed
        // For now, skip as it requires browser context and Drive API
        break;
      case 'vercel-kv': {
        const kvAdapter = new VercelKVStorageAdapter(keyPrefix);
        if (await kvAdapter.isConfigured()) {
          console.log('[storage] Using Vercel KV for persistence');
          return kvAdapter;
        }
        break;
      }
      case 'filesystem': {
        if (!isBrowser) {
          const fsAdapter = new FileSystemStorageAdapter(basePath);
          if (await fsAdapter.isConfigured()) {
            console.log('[storage] Using local filesystem for persistence');
            return fsAdapter;
          }
        }
        break;
      }
      case 'memory': {
        console.log('[storage] Using in-memory storage');
        return new InMemoryStorageAdapter();
      }
    }
  }

  // Default to memory if nothing else works
  console.log('[storage] No persistent storage configured, using in-memory only');
  return new InMemoryStorageAdapter();
}

export { InMemoryStorageAdapter } from './memory';
export { VercelKVStorageAdapter } from './vercel-kv';
export { FileSystemStorageAdapter } from './filesystem';