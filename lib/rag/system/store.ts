import { getStorageAdapter, type StorageAdapter } from '../../storage-adapter';
import type { RagChunk } from './types';

const STORAGE_KEY = 'rag/chunks';

interface RagStoreData {
  chunks: Record<string, RagChunk>;
  embeddings: Record<string, number[]>;
}

export class RagStore {
  private chunks: Map<string, RagChunk> = new Map();
  private embeddings: Map<string, number[]> = new Map();
  private storagePromise: Promise<StorageAdapter>;
  private initialized = false;

  constructor() {
    this.storagePromise = getStorageAdapter();
  }

  private async getStorage(): Promise<StorageAdapter> {
    return this.storagePromise;
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    try {
      const storage = await this.getStorage();
      const data = await storage.load(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data as string) as RagStoreData;
        if (parsed.chunks) {
          for (const [id, chunk] of Object.entries(parsed.chunks)) {
            this.chunks.set(id, chunk);
          }
        }
        if (parsed.embeddings) {
          for (const [id, embedding] of Object.entries(parsed.embeddings)) {
            this.embeddings.set(id, embedding);
          }
        }
      }
    } catch {
      // Ignore storage errors, start fresh
    }
    this.initialized = true;
  }

  private async persist(): Promise<void> {
    try {
      const storage = await this.getStorage();
      const data: RagStoreData = {
        chunks: Object.fromEntries(this.chunks),
        embeddings: Object.fromEntries(this.embeddings),
      };
      await storage.save(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore persistence errors
    }
  }

  getChunks(): Map<string, RagChunk> {
    return this.chunks;
  }

  getEmbeddings(): Map<string, number[]> {
    return this.embeddings;
  }

  async addChunk(
    text: string,
    source: string,
    sourceId: string | undefined,
    tags: string[],
    embedding?: number[]
  ): Promise<RagChunk> {
    await this.ensureInitialized();
    const chunk: RagChunk = {
      id: crypto.randomUUID(),
      text,
      source,
      sourceId,
      createdAt: Date.now(),
      tags,
      embedding,
    };
    this.chunks.set(chunk.id, chunk);
    if (embedding) this.embeddings.set(chunk.id, embedding);
    await this.persist();
    return chunk;
  }

  async addChunks(
    chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]
  ): Promise<RagChunk[]> {
    await this.ensureInitialized();
    const promises = chunks.map((c) =>
      this.addChunk(c.text, c.source, c.sourceId, c.tags ?? [], c.embedding)
    );
    return Promise.all(promises);
  }

  async getChunk(id: string): Promise<RagChunk | undefined> {
    await this.ensureInitialized();
    return this.chunks.get(id);
  }

  async listChunks(filter?: { source?: string; tag?: string }): Promise<RagChunk[]> {
    await this.ensureInitialized();
    let result = [...this.chunks.values()];
    if (filter?.source) result = result.filter((c) => c.source === filter.source);
    if (filter?.tag) result = result.filter((c) => c.tags.includes(filter.tag!));
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }

  async removeChunk(id: string): Promise<boolean> {
    await this.ensureInitialized();
    const removed = this.chunks.delete(id);
    this.embeddings.delete(id);
    if (removed) await this.persist();
    return removed;
  }

  async removeSource(source: string): Promise<number> {
    await this.ensureInitialized();
    let count = 0;
    for (const [id, chunk] of this.chunks.entries()) {
      if (chunk.source === source) {
        this.chunks.delete(id);
        this.embeddings.delete(id);
        count++;
      }
    }
    if (count > 0) await this.persist();
    return count;
  }

  async setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
    await this.ensureInitialized();
    this.embeddings.set(chunkId, embedding);
    const chunk = this.chunks.get(chunkId);
    if (chunk) chunk.embedding = embedding;
    await this.persist();
  }

  async clear(): Promise<void> {
    await this.ensureInitialized();
    this.chunks.clear();
    this.embeddings.clear();
    await this.persist();
  }

  async getStats(): Promise<{ totalChunks: number; totalEmbeddings: number; sources: string[] }> {
    await this.ensureInitialized();
    const sources = new Set<string>();
    for (const chunk of this.chunks.values()) sources.add(chunk.source);
    return {
      totalChunks: this.chunks.size,
      totalEmbeddings: this.embeddings.size,
      sources: [...sources],
    };
  }
}