/**
 * Zero-cost RAG (Retrieval-Augmented Generation) system.
 * Stores text chunks locally with embeddings for semantic search.
 * Uses the same model infrastructure for embeddings - no paid APIs.
 */

import type { MemoryFact } from '../types';
import { getStorageAdapter, type StorageAdapter } from '../storage-adapter';

const STORAGE_KEY = 'rag/chunks';

export interface RagChunk {
  id: string;
  text: string;
  embedding?: number[];
  source: string;
  sourceId?: string;
  createdAt: number;
  tags: string[];
}

interface RagStore {
  chunks: Map<string, RagChunk>;
  embeddings: Map<string, number[]>;
}

/**
 * RAG store with persistent storage (Drive/KV/Filesystem).
 * In production this would use IndexedDB or a vector database.
 */
export class RagSystem {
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

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    try {
      const storage = await this.getStorage();
      const data = await storage.load(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data as string);
        if (parsed.chunks) {
          for (const [id, chunk] of Object.entries(parsed.chunks)) {
            this.chunks.set(id, chunk as RagChunk);
          }
        }
        if (parsed.embeddings) {
          for (const [id, embedding] of Object.entries(parsed.embeddings)) {
            this.embeddings.set(id, embedding as number[]);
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
      const data = {
        chunks: Object.fromEntries(this.chunks),
        embeddings: Object.fromEntries(this.embeddings),
      };
      await storage.save(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore persistence errors
    }
  }

  /** Add a chunk to the RAG store. */
  async addChunk(text: string, source: string, sourceId?: string, tags: string[] = [], embedding?: number[]): Promise<RagChunk> {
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

  /** Add multiple chunks at once. */
  async addChunks(chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]): Promise<RagChunk[]> {
    await this.ensureInitialized();
    const promises = chunks.map((c) => this.addChunk(c.text, c.source, c.sourceId, c.tags ?? [], c.embedding));
    return Promise.all(promises);
  }

  /** Get a chunk by ID. */
  async getChunk(id: string): Promise<RagChunk | undefined> {
    await this.ensureInitialized();
    return this.chunks.get(id);
  }

  /** List all chunks, optionally filtered by source or tags. */
  async listChunks(filter?: { source?: string; tag?: string }): Promise<RagChunk[]> {
    await this.ensureInitialized();
    let result = [...this.chunks.values()];
    if (filter?.source) result = result.filter((c) => c.source === filter.source);
    if (filter?.tag) result = result.filter((c) => c.tags.includes(filter.tag!));
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Remove a chunk. */
  async removeChunk(id: string): Promise<boolean> {
    await this.ensureInitialized();
    const removed = this.chunks.delete(id);
    this.embeddings.delete(id);
    if (removed) await this.persist();
    return removed;
  }

  /** Remove all chunks from a source. */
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

  /** Set embedding for a chunk (called after embedding generation). */
  async setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
    await this.ensureInitialized();
    this.embeddings.set(chunkId, embedding);
    const chunk = this.chunks.get(chunkId);
    if (chunk) chunk.embedding = embedding;
    await this.persist();
  }

  /** Semantic search using cosine similarity. */
  async search(queryEmbedding: number[], limit: number = 5, minScore: number = 0.3): Promise<{ chunk: RagChunk; score: number }[]> {
    await this.ensureInitialized();
    if (this.embeddings.size === 0) return [];

    const results: { chunk: RagChunk; score: number }[] = [];

    for (const [chunkId, embedding] of this.embeddings.entries()) {
      const chunk = this.chunks.get(chunkId);
      if (!chunk) continue;
      const score = cosineSimilarity(queryEmbedding, embedding);
      if (score >= minScore) {
        results.push({ chunk, score });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, limit);
  }

  /** Keyword-based fallback search when no embeddings available. */
  async keywordSearch(query: string, limit: number = 5): Promise<RagChunk[]> {
    await this.ensureInitialized();
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const scored = [...this.chunks.values()].map((chunk) => {
      const text = chunk.text.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (text.includes(term)) score++;
      }
      return { chunk, score: score / terms.length };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.filter((s) => s.score > 0).slice(0, limit).map((s) => s.chunk);
  }

  /** Get store statistics. */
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

  /** Clear all chunks. */
  async clear(): Promise<void> {
    await this.ensureInitialized();
    this.chunks.clear();
    this.embeddings.clear();
    await this.persist();
  }
}

/** Cosine similarity between two vectors. */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export const ragSystem = new RagSystem();