/**
 * Legacy RAG Ingestion - DEPRECATED
 * Use Native RAG ingestion from lib/rag/ingestion.ts instead
 */

import { randomUUID } from 'node:crypto';
import type { RagChunk } from './types';
import { legacyRagStore } from './store';

export interface ChunkOptions {
  source: string;
  sourceId?: string;
  tags?: string[];
  embedding?: number[];
}

export async function addChunk(
  text: string,
  options: ChunkOptions
): Promise<RagChunk> {
  await legacyRagStore.initialize();

  const chunk: RagChunk = {
    id: randomUUID(),
    text,
    embedding: options.embedding,
    source: options.source,
    sourceId: options.sourceId,
    createdAt: Date.now(),
    tags: options.tags ?? [],
  };

  legacyRagStore.getChunks().set(chunk.id, chunk);
  if (chunk.embedding) {
    legacyRagStore.getEmbeddings().set(chunk.id, chunk.embedding);
  }

  await legacyRagStore.persist();
  return chunk;
}

export async function removeChunk(chunkId: string): Promise<boolean> {
  await legacyRagStore.initialize();
  const removed = legacyRagStore.getChunks().delete(chunkId);
  legacyRagStore.getEmbeddings().delete(chunkId);
  if (removed) await legacyRagStore.persist();
  return removed;
}

export async function removeSource(source: string): Promise<number> {
  await legacyRagStore.initialize();
  let count = 0;
  const chunks = legacyRagStore.getChunks();
  const embeddings = legacyRagStore.getEmbeddings();

  for (const [id, chunk] of chunks) {
    if (chunk.source === source) {
      chunks.delete(id);
      embeddings.delete(id);
      count++;
    }
  }

  if (count > 0) await legacyRagStore.persist();
  return count;
}

export async function setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
  await legacyRagStore.initialize();
  const chunk = legacyRagStore.getChunks().get(chunkId);
  if (!chunk) throw new Error('Chunk not found');

  chunk.embedding = embedding;
  legacyRagStore.getEmbeddings().set(chunkId, embedding);
  await legacyRagStore.persist();
}

export async function getChunk(chunkId: string): Promise<RagChunk | null> {
  await legacyRagStore.initialize();
  return legacyRagStore.getChunks().get(chunkId) ?? null;
}

export async function getStats(): Promise<{
  totalChunks: number;
  totalEmbeddings: number;
  sources: string[];
}> {
  await legacyRagStore.initialize();
  const chunks = legacyRagStore.getChunks();
  const embeddings = legacyRagStore.getEmbeddings();
  const sources = new Set<string>();

  for (const chunk of chunks.values()) {
    sources.add(chunk.source);
  }

  return {
    totalChunks: chunks.size,
    totalEmbeddings: embeddings.size,
    sources: [...sources],
  };
}