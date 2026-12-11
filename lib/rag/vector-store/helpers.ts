import type { DocumentChunk } from '../ingestion';
import type { VectorStore, VectorRecord } from './types';

export function chunksToVectorRecords(
  chunks: DocumentChunk[],
  collectionName: string
): VectorRecord[] {
  return chunks
    .filter(c => c.embedding && c.embedding.length > 0)
    .map(chunk => ({
      id: chunk.id,
      vector: chunk.embedding!,
      document: chunk.text,
      metadata: {
        collection: collectionName,
        source: chunk.metadata.source,
        sourceId: chunk.metadata.sourceId,
        chunkIndex: chunk.index,
        startChar: chunk.startChar,
        endChar: chunk.endChar,
        tokenCount: chunk.tokenCount,
        createdAt: chunk.metadata.createdAt?.toISOString() ?? Date.now(),
        tags: chunk.metadata.keywords?.join(',') ?? '',
        ...chunk.metadata,
      },
    }));
}

/**
 * Get vector store records with pagination
 */
export async function getVectorStoreRecords(
  store: VectorStore,
  limit: number = 100,
  offset: number = 0
): Promise<VectorRecord[]> {
  return store.list({ limit, offset });
}

/**
 * Get unique sources from vector store
 */
export async function getVectorStoreSources(
  store: VectorStore,
  limit: number = 10000
): Promise<string[]> {
  const records = await store.list({ limit });
  const sources = new Set<string>();
  for (const record of records) {
    if (record.metadata.source) {
      sources.add(record.metadata.source as string);
    }
  }
  return [...sources];
}