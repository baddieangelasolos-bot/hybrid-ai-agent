/**
 * Legacy RAG Store - DEPRECATED
 * Use Native RAG vector stores from lib/rag/vector-store.ts instead
 */

import type { RagChunk } from './types';

const STORAGE_KEY = 'rag/chunks';

interface RagStore {
  chunks: Map<string, RagChunk>;
  embeddings: Map<string, number[]>;
}

interface StorageData {
  chunks?: Record<string, RagChunk>;
  embeddings?: Record<string, number[]>;
}

class LegacyRagStore {
  private store: RagStore = { chunks: new Map(), embeddings: new Map() };
  private persistenceEnabled = true;
  private loaded = false;

  async initialize(): Promise<void> {
    if (this.loaded) return;
    await this.load();
    this.loaded = true;
  }

  private async load(): Promise<void> {
    const { getStorageAdapter } = await import('../../storage-adapter');
    const adapter = await getStorageAdapter();
    try {
      const data = await adapter.load(STORAGE_KEY);
      if (data) {
        const parsed = data as unknown as StorageData;
        this.store.chunks = new Map(Object.entries(parsed.chunks || {}));
        this.store.embeddings = new Map(Object.entries(parsed.embeddings || {}));
      }
    } catch {
      // Ignore load errors
    }
  }

  async persist(): Promise<void> {
    if (!this.persistenceEnabled) return;
    const { getStorageAdapter } = await import('../../storage-adapter');
    const adapter = await getStorageAdapter();
    await adapter.save(STORAGE_KEY, JSON.stringify({
      chunks: Object.fromEntries(this.store.chunks),
      embeddings: Object.fromEntries(this.store.embeddings),
    }));
  }

  setPersistence(enabled: boolean): void {
    this.persistenceEnabled = enabled;
  }

  getChunks(): Map<string, RagChunk> {
    return this.store.chunks;
  }

  getEmbeddings(): Map<string, number[]> {
    return this.store.embeddings;
  }
}

export const legacyRagStore = new LegacyRagStore();