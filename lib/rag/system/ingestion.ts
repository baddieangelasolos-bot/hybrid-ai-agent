import type { RagChunk } from './types';
import { RagStore } from './store';

export async function addChunk(
  store: RagStore,
  text: string,
  source: string,
  sourceId?: string,
  tags: string[] = [],
  embedding?: number[]
): Promise<RagChunk> {
  return store.addChunk(text, source, sourceId, tags, embedding);
}

export async function addChunks(
  store: RagStore,
  chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]
): Promise<RagChunk[]> {
  return store.addChunks(chunks);
}

export async function getChunk(store: RagStore, id: string): Promise<RagChunk | undefined> {
  return store.getChunk(id);
}

export async function removeChunk(store: RagStore, id: string): Promise<boolean> {
  return store.removeChunk(id);
}

export async function removeSource(store: RagStore, source: string): Promise<number> {
  return store.removeSource(source);
}

export async function setEmbedding(store: RagStore, chunkId: string, embedding: number[]): Promise<void> {
  return store.setEmbedding(chunkId, embedding);
}

export async function getStats(store: RagStore): Promise<{ totalChunks: number; totalEmbeddings: number; sources: string[] }> {
  return store.getStats();
}

export async function clear(store: RagStore): Promise<void> {
  return store.clear();
}

export async function listChunks(
  store: RagStore,
  filter?: { source?: string; tag?: string }
): Promise<RagChunk[]> {
  return store.listChunks(filter);
}