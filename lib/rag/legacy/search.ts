/**
 * Legacy RAG Search - DEPRECATED
 * Use Native RAG retrieval from lib/rag/retrieval.ts instead
 */

import type { RagChunk, RagSearchResult } from './types';
import { legacyRagStore } from './store';
import { cosineSimilarity } from '../embeddings';

export async function keywordSearch(query: string, limit: number = 5): Promise<RagSearchResult[]> {
  await legacyRagStore.initialize();
  const chunks = legacyRagStore.getChunks();
  const results: RagSearchResult[] = [];
  const queryLower = query.toLowerCase();

  for (const chunk of chunks.values()) {
    const score = calculateKeywordScore(chunk.text, queryLower);
    if (score > 0) {
      results.push({ chunk, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

export async function semanticSearch(
  embedding: number[],
  limit: number = 5,
  minScore: number = 0.3
): Promise<RagSearchResult[]> {
  await legacyRagStore.initialize();
  const chunks = legacyRagStore.getChunks();
  const embeddings = legacyRagStore.getEmbeddings();
  const results: RagSearchResult[] = [];

  for (const [id, chunk] of chunks) {
    const chunkEmbedding = embeddings.get(id);
    if (!chunkEmbedding || chunkEmbedding.length !== embedding.length) continue;

    const score = cosineSimilarity(embedding, chunkEmbedding);
    if (score >= minScore) {
      results.push({ chunk, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

function calculateKeywordScore(text: string, queryLower: string): number {
  const textLower = text.toLowerCase();
  const queryWords = queryLower.split(/\s+/).filter(w => w.length > 2);
  if (queryWords.length === 0) return 0;

  let matches = 0;
  for (const word of queryWords) {
    if (textLower.includes(word)) matches++;
  }
  return matches / queryWords.length;
}

export async function listChunks(filter: { source?: string; tag?: string } = {}): Promise<RagChunk[]> {
  await legacyRagStore.initialize();
  const chunks = legacyRagStore.getChunks();
  const results: RagChunk[] = [];

  for (const chunk of chunks.values()) {
    if (filter.source && chunk.source !== filter.source) continue;
    if (filter.tag && !chunk.tags.includes(filter.tag)) continue;
    results.push(chunk);
  }

  return results.sort((a, b) => b.createdAt - a.createdAt);
}