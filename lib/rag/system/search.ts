import type { RagChunk } from './types';
import { cosineSimilarity } from './utils';

export async function search(
  embeddings: Map<string, number[]>,
  chunks: Map<string, RagChunk>,
  queryEmbedding: number[],
  limit: number = 5,
  minScore: number = 0.3
): Promise<{ chunk: RagChunk; score: number }[]> {
  if (embeddings.size === 0) return [];

  const results: { chunk: RagChunk; score: number }[] = [];

  for (const [chunkId, embedding] of embeddings.entries()) {
    const chunk = chunks.get(chunkId);
    if (!chunk) continue;
    const score = cosineSimilarity(queryEmbedding, embedding);
    if (score >= minScore) {
      results.push({ chunk, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit);
}

export async function keywordSearch(
  chunks: Map<string, RagChunk>,
  query: string,
  limit: number = 5
): Promise<RagChunk[]> {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [...chunks.values()].map((chunk) => {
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

export async function listChunks(
  chunks: Map<string, RagChunk>,
  filter?: { source?: string; tag?: string }
): Promise<RagChunk[]> {
  let result = [...chunks.values()];
  if (filter?.source) result = result.filter((c) => c.source === filter.source);
  if (filter?.tag) result = result.filter((c) => c.tags.includes(filter.tag!));
  return result.sort((a, b) => b.createdAt - a.createdAt);
}