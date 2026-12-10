/**
 * Native RAG System - Main Export
 * Combines all RAG components and integrates with existing RagSystem.
 */

// Native RAG (new)
export * from './embeddings';
export * from './ingestion';
export * from './vector-store';
export * from './retrieval';
export * from './reranking';
export * from './agentic';

// Legacy RAG (deprecated - for backward compatibility)
export * from './legacy';

import { RagSystem, ragSystem as existingRagSystem, type RagChunk, type RagSearchResult, type RagGenerateOptions, type RagGenerateResult, type StreamingCallbacks } from './legacy/rag-system';
import { ingestDocument, ingestDocuments, type IngestionOptions, type IngestionResult, type DocumentChunk, type DocumentMetadata } from './ingestion';
import { createVectorStore, VectorStore, type VectorStoreConfig, type VectorRecord, type SearchOptions, type SearchResult, chunksToVectorRecords, getVectorStoreRecords, getVectorStoreSources } from './vector-store';
import { HybridRetriever, RetrievalResult, RetrievalContext, RetrievalConfig, BM25Index, getDefaultRetriever, createRetriever } from './retrieval';
import { RerankerManager, RerankResult, RerankerConfig, HeuristicWeights, getDefaultReranker, createReranker } from './reranking';
import { AgenticRAG, AgenticConfig, QueryPlan, SynthesisResult, Citation, VerificationResult, getDefaultAgenticRAG, createAgenticRAG } from './agentic';
import { generateEmbedding, embedChunks, getEmbeddingDimension, getEmbeddingProviderName } from './embeddings';

export interface NativeRagConfig {
  vectorStore: VectorStoreConfig;
  retrieval: Partial<RetrievalConfig>;
  reranker: Partial<RerankerConfig>;
  agentic: Partial<AgenticConfig>;
  collectionName: string;
}

export interface NativeRagSystem {
  config: NativeRagConfig;
  vectorStore: VectorStore;
  retriever: HybridRetriever;
  reranker: RerankerManager;
  agentic: AgenticRAG;
  initialized: boolean;
}

const DEFAULT_NATIVE_CONFIG: NativeRagConfig = {
  vectorStore: {
    collectionName: 'default',
    dimension: 384,
    distanceMetric: 'cosine',
  },
  retrieval: {
    denseWeight: 0.5,
    sparseWeight: 0.3,
    keywordWeight: 0.2,
    topK: 10,
    minScore: 0.0,
    enableDense: true,
    enableSparse: true,
    enableKeyword: true,
    fusionMethod: 'rrf',
    rrfK: 60,
  },
  reranker: {
    type: 'heuristic',
    topK: 10,
    threshold: 0.0,
    heuristicWeights: {
      recency: 0.15,
      sourceAuthority: 0.20,
      chunkPosition: 0.10,
      length: 0.10,
      keywordMatch: 0.25,
      semanticSimilarity: 0.20,
    },
  },
  agentic: {
    maxSteps: 5,
    maxSubQueries: 3,
    retrievalTopK: 20,
    rerankTopK: 10,
    synthesisMaxTokens: 2048,
    enableSelfCorrection: true,
    selfCorrectionThreshold: 0.7,
    maxSelfCorrectionAttempts: 2,
  },
  collectionName: 'default',
};

let nativeRagInstance: NativeRagSystem | null = null;

export async function initializeNativeRag(config: Partial<NativeRagConfig> = {}): Promise<NativeRagSystem> {
  if (nativeRagInstance?.initialized) {
    return nativeRagInstance;
  }

  const mergedConfig = { ...DEFAULT_NATIVE_CONFIG, ...config };
  const dimension = mergedConfig.vectorStore.dimension ?? getEmbeddingDimension();
  
  const vectorStoreConfig: VectorStoreConfig = {
    ...mergedConfig.vectorStore,
    collectionName: mergedConfig.collectionName,
    dimension,
  };

  const vectorStore = await createVectorStore({
    type: 'memory',
    config: vectorStoreConfig,
  });

  const retriever = createRetriever(mergedConfig.retrieval);
  await retriever.initialize(vectorStore);

  const reranker = createReranker(mergedConfig.reranker);
  const agentic = createAgenticRAG(retriever, reranker, mergedConfig.agentic);

  nativeRagInstance = {
    config: mergedConfig,
    vectorStore,
    retriever,
    reranker,
    agentic,
    initialized: true,
  };

  return nativeRagInstance;
}

export function getNativeRag(): NativeRagSystem | null {
  return nativeRagInstance;
}

export async function ingestAndIndex(
  buffer: Buffer,
  filename?: string,
  options: IngestionOptions = {}
): Promise<IngestionResult> {
  const rag = await initializeNativeRag();
  const result = await ingestDocument(buffer, filename, { ...options, generateEmbeddings: true });
  
  if (result.chunks.length > 0) {
    await rag.retriever.addChunks(result.chunks);
  }
  
  return result;
}

export async function ingestMultipleAndIndex(
  files: Array<{ buffer: Buffer; filename?: string }>,
  options: IngestionOptions = {}
): Promise<IngestionResult[]> {
  const rag = await initializeNativeRag();
  const results = await ingestDocuments(files, { ...options, generateEmbeddings: true });
  
  for (const result of results) {
    if (result.chunks.length > 0) {
      await rag.retriever.addChunks(result.chunks);
    }
  }
  
  return results;
}

export async function searchNative(
  query: string,
  options: {
    topK?: number;
    filters?: Record<string, unknown>;
    collections?: string[];
    useAgentic?: boolean;
    useReranker?: boolean;
  } = {}
): Promise<RetrievalResult[]> {
  const rag = await initializeNativeRag();
  
  if (options.useAgentic) {
    const result = await rag.agentic.query(query, options.collections);
    return result.citations.map(c => ({
      id: c.documentId,
      document: c.text,
      metadata: c.metadata,
      score: c.score,
      denseScore: undefined,
      sparseScore: undefined,
      keywordScore: undefined,
    }));
  }

  const queryEmbedding = await generateEmbedding(query);
  const context: RetrievalContext = {
    query,
    queryEmbedding,
    filters: options.filters,
    collections: options.collections,
  };

  const results = await rag.retriever.search(context);
  
  if (options.useReranker !== false) {
    const reranked = await rag.reranker.rerank(query, results);
    return reranked.map(r => ({
      id: r.id,
      document: r.document,
      metadata: r.metadata,
      score: r.rerankScore,
      denseScore: r.denseScore,
      sparseScore: r.sparseScore,
      keywordScore: r.keywordScore,
    }));
  }
  
  return results;
}

export async function generateNative(
  query: string,
  options: {
    topK?: number;
    filters?: Record<string, unknown>;
    collections?: string[];
    useAgentic?: boolean;
    stream?: boolean;
    onChunk?: (chunk: string) => void;
  } = {}
): Promise<{ answer: string; citations: Citation[]; metadata: SynthesisResult['metadata'] }> {
  const rag = await initializeNativeRag();
  
  if (options.useAgentic) {
    const result = await rag.agentic.query(query, options.collections);
    return {
      answer: result.answer,
      citations: result.citations,
      metadata: result.metadata,
    };
  }

  const results = await searchNative(query, {
    topK: options.topK ?? 10,
    filters: options.filters,
    collections: options.collections,
    useReranker: true,
  });

  const topResults = results.slice(0, options.topK ?? 5);
  const citations: Citation[] = topResults.map((r, i) => ({
    id: `cite-${i + 1}`,
    documentId: r.id,
    text: r.document.slice(0, 500),
    source: (r.metadata.source as string) ?? 'unknown',
    chunkIndex: (r.metadata.chunkIndex as number) ?? 0,
    score: r.score,
    metadata: r.metadata,
  }));

  const context = topResults.map((r, i) => `[${i + 1}] ${r.document}`).join('\n\n');
  
  let answer: string;
  if (process.env.KILO_API_KEY) {
    const response = await fetch('https://api.kilo.ai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.KILO_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'kilo-auto/free',
        messages: [
          {
            role: 'system',
            content: 'Answer the query using ONLY the provided context. Cite sources using [1], [2], etc. Be concise and accurate.'
          },
          {
            role: 'user',
            content: `Query: ${query}\n\nContext:\n${context}`
          }
        ],
        temperature: 0.2,
        max_tokens: 2048,
        stream: options.stream ?? false,
      }),
    });

    if (response.ok) {
      const data = await response.json();
      answer = data.choices?.[0]?.message?.content ?? 'No answer generated';
    } else {
      answer = `Based on the retrieved documents:\n\n${topResults.map((r, i) => `[${i + 1}] ${r.document.slice(0, 300)}...`).join('\n\n')}`;
    }
  } else {
    answer = `Based on the retrieved documents:\n\n${topResults.map((r, i) => `[${i + 1}] ${r.document.slice(0, 300)}...`).join('\n\n')}`;
  }

  return {
    answer,
    citations,
    metadata: {
      totalRetrieved: results.length,
      totalReranked: results.length,
      totalCited: citations.length,
      processingTimeMs: 0,
    },
  };
}

export async function streamGenerateNative(
  query: string,
  options: {
    topK?: number;
    filters?: Record<string, unknown>;
    collections?: string[];
    useAgentic?: boolean;
    onContent?: (content: string) => void;
    onCitations?: (citations: Citation[]) => void;
    onComplete?: (result: { answer: string; citations: Citation[] }) => void;
    onError?: (error: Error) => void;
  } = {}
): Promise<void> {
  try {
    const result = await generateNative(query, {
      ...options,
      stream: true,
    });

    if (options.onContent) {
      const words = result.answer.split(' ');
      for (const word of words) {
        options.onContent(word + ' ');
        await new Promise(r => setTimeout(r, 10));
      }
    }

    if (options.onCitations) {
      options.onCitations(result.citations);
    }

    if (options.onComplete) {
      options.onComplete({ answer: result.answer, citations: result.citations });
    }
  } catch (error) {
    if (options.onError) {
      options.onError(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

export async function deleteDocument(source: string): Promise<number> {
  const rag = await initializeNativeRag();
  return rag.vectorStore.deleteByFilter({ source });
}

export async function clearCollection(): Promise<void> {
  const rag = await initializeNativeRag();
  await rag.vectorStore.clear();
  rag.retriever = createRetriever(rag.config.retrieval);
  await rag.retriever.initialize(rag.vectorStore);
}

export async function getCollectionStats(): Promise<{
  totalVectors: number;
  totalDocuments: number;
  sources: string[];
  embeddingDimension: number;
}> {
  const rag = await initializeNativeRag();
  const count = await rag.vectorStore.count();
  const records = await rag.vectorStore.list({ limit: 10000 });
  
  const sources = new Set<string>();
  for (const record of records) {
    if (record.metadata.source) {
      sources.add(record.metadata.source as string);
    }
  }

  return {
    totalVectors: count,
    totalDocuments: sources.size,
    sources: [...sources],
    embeddingDimension: rag.config.vectorStore.dimension,
  };
}

export { 
  RagSystem, 
  existingRagSystem as ragSystem,
  type RagChunk, 
  type RagSearchResult, 
  type RagGenerateOptions, 
  type RagGenerateResult, 
  type StreamingCallbacks 
};

export {
  ingestDocument,
  ingestDocuments,
};
export type { IngestionOptions, IngestionResult, DocumentChunk, DocumentMetadata };

export {
  createVectorStore,
  chunksToVectorRecords,
  getVectorStoreRecords,
  getVectorStoreSources,
};
export type { VectorStore, VectorStoreConfig, VectorRecord, SearchOptions, SearchResult };

export {
  HybridRetriever,
  BM25Index,
  getDefaultRetriever,
  createRetriever,
};
export type { RetrievalConfig, RetrievalResult, RetrievalContext };

export {
  RerankerManager,
  getDefaultReranker,
  createReranker,
};
export type { RerankerConfig, RerankResult, HeuristicWeights };

export {
  AgenticRAG,
  getDefaultAgenticRAG,
  createAgenticRAG,
};
export type { AgenticConfig, QueryPlan, SynthesisResult, Citation, VerificationResult };

export {
  generateEmbedding,
  embedChunks,
  getEmbeddingDimension,
  getEmbeddingProviderName,
};

export async function isRAGEnabled(): Promise<boolean> {
  try {
    const rag = await initializeNativeRag();
    return rag.initialized;
  } catch {
    return false;
  }
}