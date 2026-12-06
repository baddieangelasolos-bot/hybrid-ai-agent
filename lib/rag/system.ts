/**
 * Zero-cost RAG (Retrieval-Augmented Generation) system.
 * Stores text chunks locally with embeddings for semantic search.
 * Uses the same model infrastructure for embeddings - no paid APIs.
 */

import type { MemoryFact } from '../types';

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
 * Simple in-memory RAG store with localStorage persistence.
 * In production this would use IndexedDB or a vector database.
 */
export class RagSystem {
  private chunks: Map<string, RagChunk> = new Map();
  private embeddings: Map<string, number[]> = new Map();

  /** Add a chunk to the RAG store. */
  addChunk(text: string, source: string, sourceId?: string, tags: string[] = [], embedding?: number[]): RagChunk {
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
    return chunk;
  }

  /** Add multiple chunks at once. */
  addChunks(chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]): RagChunk[] {
    return chunks.map((c) => this.addChunk(c.text, c.source, c.sourceId, c.tags ?? [], c.embedding));
  }

  /** Get a chunk by ID. */
  getChunk(id: string): RagChunk | undefined {
    return this.chunks.get(id);
  }

  /** List all chunks, optionally filtered by source or tags. */
  listChunks(filter?: { source?: string; tag?: string }): RagChunk[] {
    let result = [...this.chunks.values()];
    if (filter?.source) result = result.filter((c) => c.source === filter.source);
    if (filter?.tag) result = result.filter((c) => c.tags.includes(filter.tag!));
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Remove a chunk. */
  removeChunk(id: string): boolean {
    const removed = this.chunks.delete(id);
    this.embeddings.delete(id);
    return removed;
  }

  /** Remove all chunks from a source. */
  removeSource(source: string): number {
    let count = 0;
    for (const [id, chunk] of this.chunks.entries()) {
      if (chunk.source === source) {
        this.chunks.delete(id);
        this.embeddings.delete(id);
        count++;
      }
    }
    return count;
  }

  /** Set embedding for a chunk (called after embedding generation). */
  setEmbedding(chunkId: string, embedding: number[]): void {
    this.embeddings.set(chunkId, embedding);
    const chunk = this.chunks.get(chunkId);
    if (chunk) chunk.embedding = embedding;
  }

  /** Semantic search using cosine similarity. */
  search(queryEmbedding: number[], limit: number = 5, minScore: number = 0.3): { chunk: RagChunk; score: number }[] {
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
  keywordSearch(query: string, limit: number = 5): RagChunk[] {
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
  getStats(): { totalChunks: number; totalEmbeddings: number; sources: string[] } {
    const sources = new Set<string>();
    for (const chunk of this.chunks.values()) sources.add(chunk.source);
    return {
      totalChunks: this.chunks.size,
      totalEmbeddings: this.embeddings.size,
      sources: [...sources],
    };
  }

  /** Clear all chunks. */
  clear(): void {
    this.chunks.clear();
    this.embeddings.clear();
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
