/**
 * Legacy RagSystem - DEPRECATED
 * Use Native RAG from lib/rag/index.ts instead
 * 
 * This class provides backward compatibility for existing API routes.
 */

import type { MemoryFact } from '../../types';
import { getStorageAdapter, type StorageAdapter } from '../../storage-adapter';
import { nvidiaRagClient } from './nvidia-client';
import type { NvidiaRagConfig as NvidiaRagConfigType, PromptRequest, DocumentSearchRequest, ChainResponse as ChainResponseType, Citations, Metrics, SourceResult, SummaryResponse, ConfigurationResponse, RAGHealthResponse } from './nvidia-client';
import { legacyRagStore } from './store';
import { keywordSearch, semanticSearch, listChunks } from './search';
import { addChunk, removeChunk, removeSource, setEmbedding, getChunk, getStats } from './ingestion';
import { generateEmbedding } from '../embeddings';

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

// Types are now imported from ./nvidia-client
type NvidiaRagConfig = NvidiaRagConfigType;

export interface RagSearchResult {
  chunk: RagChunk;
  score: number;
  sourceResult?: SourceResult;
}

export interface RagGenerateOptions {
  query: string;
  collectionNames?: string[];
  useKnowledgeBase?: boolean;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  rerankerTopK?: number;
  vdbTopK?: number;
  enableReranker?: boolean;
  enableQueryRewriting?: boolean;
  enableCitations?: boolean;
  enableGuardrails?: boolean;
  enableFilterGenerator?: boolean;
  filterExpr?: string | Record<string, unknown>[];
  confidenceThreshold?: number;
  agentic?: boolean;
  model?: string;
  systemPrompt?: string;
}

export interface RagGenerateResult {
  answer: string;
  citations: any[];
  context: string;
  metrics?: Metrics;
}

export interface StreamingCallbacks {
  onChunk?: (chunk: string) => void;
  onCitation?: (citation: any) => void;
  onComplete?: (result: RagGenerateResult) => void;
  onError?: (error: Error) => void;
}

export interface ChainResponse {
  answer: string;
  citations: any[];
  context: string;
}

export class RagSystem {
  private nvidiaConfig: NvidiaRagConfig = {
    enabled: false,
    serverUrl: process.env.NVIDIA_RAG_URL || 'http://localhost:8000',
  };

  async initialize(config?: Partial<NvidiaRagConfig>): Promise<void> {
    if (config) {
      this.nvidiaConfig = { ...this.nvidiaConfig, ...config };
    }
    await nvidiaRagClient.initialize(this.nvidiaConfig);
    await legacyRagStore.initialize();
  }

  async addChunk(
    text: string,
    source: string,
    sourceId?: string,
    tags?: string[],
    embedding?: number[]
  ): Promise<RagChunk> {
    return addChunk(text, { source, sourceId, tags, embedding });
  }

  async removeChunk(chunkId: string): Promise<boolean> {
    return removeChunk(chunkId);
  }

  async removeSource(source: string): Promise<number> {
    return removeSource(source);
  }

  async setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
    return setEmbedding(chunkId, embedding);
  }

  async getChunk(chunkId: string): Promise<RagChunk | null> {
    return getChunk(chunkId);
  }

  async search(embedding: number[], limit: number = 5, minScore: number = 0.3): Promise<RagSearchResult[]> {
    return semanticSearch(embedding, limit, minScore);
  }

  async keywordSearch(query: string, limit: number = 5): Promise<RagSearchResult[]> {
    return keywordSearch(query, limit);
  }

  async listChunks(filter: { source?: string; tag?: string } = {}): Promise<RagChunk[]> {
    return listChunks(filter);
  }

  async getStats(): Promise<{
    totalChunks: number;
    totalEmbeddings: number;
    sources: string[];
  }> {
    return getStats();
  }

  async prompt(request: PromptRequest): Promise<ChainResponse> {
    return nvidiaRagClient.prompt(request);
  }

  async *streamPrompt(request: PromptRequest, callbacks?: StreamingCallbacks): AsyncGenerator<string> {
    for await (const chunk of nvidiaRagClient.streamPrompt(request)) {
      callbacks?.onChunk?.(chunk);
      yield chunk;
    }
  }

  async searchDocuments(request: DocumentSearchRequest): Promise<SourceResult[]> {
    return nvidiaRagClient.searchDocuments(request);
  }

  async summarize(text: string): Promise<SummaryResponse> {
    return nvidiaRagClient.summarize(text);
  }

  async getConfiguration(): Promise<ConfigurationResponse> {
    return nvidiaRagClient.getConfiguration();
  }

  async healthCheck(): Promise<RAGHealthResponse> {
    return nvidiaRagClient.healthCheck();
  }
}

export const ragSystem = new RagSystem();