/**
 * RAG (Retrieval-Augmented Generation) system with NVIDIA RAG server integration.
 * Supports both local zero-cost RAG and advanced NVIDIA RAG features via proxy.
 */

import type { MemoryFact } from '../types';
import { getStorageAdapter, type StorageAdapter } from '../storage-adapter';
import {
  nvidiaRagClient,
  NvidiaRagClient,
  type PromptRequest,
  type DocumentSearchRequest,
  type ChainResponse,
  type Citations,
  type Metrics,
  type SourceResult,
  type SummaryResponse,
  type ConfigurationResponse,
  type RAGHealthResponse,
} from './nvidia-rag-client';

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

export interface NvidiaRagConfig {
  enabled: boolean;
  serverUrl: string;
  defaultCollection?: string;
  defaultModel?: string;
  defaultEmbeddingModel?: string;
  defaultRerankerModel?: string;
  defaultVlmModel?: string;
  defaultLlmEndpoint?: string;
  defaultEmbeddingEndpoint?: string;
  defaultRerankerEndpoint?: string;
  defaultVlmEndpoint?: string;
  defaultVdbEndpoint?: string;
}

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
  citations?: Citations;
  metrics?: Metrics;
  eventType?: string;
  stage?: string;
}

export interface StreamingCallbacks {
  onContent?: (content: string) => void;
  onReasoning?: (reasoning: string) => void;
  onCitations?: (citations: Citations) => void;
  onMetrics?: (metrics: Metrics) => void;
  onStage?: (stage: string, eventType: string) => void;
  onComplete?: (result: RagGenerateResult) => void;
  onError?: (error: Error) => void;
}

/**
 * RAG system with persistent local storage and NVIDIA RAG server integration.
 */
export class RagSystem {
  private chunks: Map<string, RagChunk> = new Map();
  private embeddings: Map<string, number[]> = new Map();
  private storagePromise: Promise<StorageAdapter>;
  private initialized = false;
  private nvidiaClient: NvidiaRagClient | null = null;
  private nvidiaConfig: NvidiaRagConfig = {
    enabled: false,
    serverUrl: process.env.NVIDIA_RAG_SERVER_URL ?? 'http://localhost:8081',
    defaultCollection: 'multimodal_data',
    defaultModel: 'nvidia/nemotron-3-super-120b-a12b',
    defaultEmbeddingModel: 'nvidia/llama-nemotron-embed-vl-1b-v2',
    defaultRerankerModel: 'nvidia/llama-nemotron-rerank-1b-v2',
    defaultVlmModel: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    defaultLlmEndpoint: process.env.NVIDIA_LLM_ENDPOINT ?? '',
    defaultEmbeddingEndpoint: process.env.NVIDIA_EMBEDDING_ENDPOINT ?? 'https://integrate.api.nvidia.com/v1',
    defaultRerankerEndpoint: process.env.NVIDIA_RERANKER_ENDPOINT ?? '',
    defaultVlmEndpoint: process.env.NVIDIA_VLM_ENDPOINT ?? 'https://integrate.api.nvidia.com/v1',
    defaultVdbEndpoint: process.env.NVIDIA_VDB_ENDPOINT ?? 'http://elasticsearch:9200',
  };

  constructor() {
    this.storagePromise = getStorageAdapter();
    this.initNvidiaClient();
  }

  private initNvidiaClient(): void {
    const enabled = process.env.NVIDIA_RAG_ENABLED === 'true';
    if (enabled) {
      this.nvidiaConfig.enabled = true;
      this.nvidiaConfig.serverUrl = process.env.NVIDIA_RAG_SERVER_URL ?? this.nvidiaConfig.serverUrl;
      this.nvidiaConfig.defaultCollection = process.env.NVIDIA_RAG_DEFAULT_COLLECTION ?? this.nvidiaConfig.defaultCollection;
      this.nvidiaConfig.defaultModel = process.env.NVIDIA_RAG_DEFAULT_MODEL ?? this.nvidiaConfig.defaultModel;
      this.nvidiaConfig.defaultEmbeddingModel = process.env.NVIDIA_RAG_EMBEDDING_MODEL ?? this.nvidiaConfig.defaultEmbeddingModel;
      this.nvidiaConfig.defaultRerankerModel = process.env.NVIDIA_RAG_RERANKER_MODEL ?? this.nvidiaConfig.defaultRerankerModel;
      this.nvidiaConfig.defaultVlmModel = process.env.NVIDIA_RAG_VLM_MODEL ?? this.nvidiaConfig.defaultVlmModel;
      this.nvidiaConfig.defaultLlmEndpoint = process.env.NVIDIA_LLM_ENDPOINT ?? this.nvidiaConfig.defaultLlmEndpoint;
      this.nvidiaConfig.defaultEmbeddingEndpoint = process.env.NVIDIA_EMBEDDING_ENDPOINT ?? this.nvidiaConfig.defaultEmbeddingEndpoint;
      this.nvidiaConfig.defaultRerankerEndpoint = process.env.NVIDIA_RERANKER_ENDPOINT ?? this.nvidiaConfig.defaultRerankerEndpoint;
      this.nvidiaConfig.defaultVlmEndpoint = process.env.NVIDIA_VLM_ENDPOINT ?? this.nvidiaConfig.defaultVlmEndpoint;
      this.nvidiaConfig.defaultVdbEndpoint = process.env.NVIDIA_VDB_ENDPOINT ?? this.nvidiaConfig.defaultVdbEndpoint;

      this.nvidiaClient = new NvidiaRagClient({
        baseUrl: this.nvidiaConfig.serverUrl,
        timeout: parseInt(process.env.NVIDIA_RAG_TIMEOUT ?? '120000', 10),
      });
    }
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

  /** Add a chunk to the local RAG store. */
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

  /** Add multiple chunks at once to local store. */
  async addChunks(chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]): Promise<RagChunk[]> {
    await this.ensureInitialized();
    const promises = chunks.map((c) => this.addChunk(c.text, c.source, c.sourceId, c.tags ?? [], c.embedding));
    return Promise.all(promises);
  }

  /** Get a chunk by ID from local store. */
  async getChunk(id: string): Promise<RagChunk | undefined> {
    await this.ensureInitialized();
    return this.chunks.get(id);
  }

  /** List all chunks from local store, optionally filtered by source or tags. */
  async listChunks(filter?: { source?: string; tag?: string }): Promise<RagChunk[]> {
    await this.ensureInitialized();
    let result = [...this.chunks.values()];
    if (filter?.source) result = result.filter((c) => c.source === filter.source);
    if (filter?.tag) result = result.filter((c) => c.tags.includes(filter.tag!));
    return result.sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Remove a chunk from local store. */
  async removeChunk(id: string): Promise<boolean> {
    await this.ensureInitialized();
    const removed = this.chunks.delete(id);
    this.embeddings.delete(id);
    if (removed) await this.persist();
    return removed;
  }

  /** Remove all chunks from a source in local store. */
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

  /** Set embedding for a chunk in local store. */
  async setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
    await this.ensureInitialized();
    this.embeddings.set(chunkId, embedding);
    const chunk = this.chunks.get(chunkId);
    if (chunk) chunk.embedding = embedding;
    await this.persist();
  }

  /** Semantic search using cosine similarity on local embeddings. */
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

  /** Get local store statistics. */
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

  /** Clear all chunks from local store. */
  async clear(): Promise<void> {
    await this.ensureInitialized();
    this.chunks.clear();
    this.embeddings.clear();
    await this.persist();
  }

  // ============================================================
  // NVIDIA RAG Server Integration (Advanced Features)
  // ============================================================

  /** Check if NVIDIA RAG integration is enabled and configured. */
  isNvidiaEnabled(): boolean {
    return this.nvidiaConfig.enabled && this.nvidiaClient !== null;
  }

  /** Get the NVIDIA RAG client instance. */
  getNvidiaClient(): NvidiaRagClient | null {
    return this.nvidiaClient;
  }

  /** Get current NVIDIA RAG configuration. */
  getNvidiaConfig(): NvidiaRagConfig {
    return { ...this.nvidiaConfig };
  }

  /** Update NVIDIA RAG configuration at runtime. */
  setNvidiaConfig(config: Partial<NvidiaRagConfig>): void {
    this.nvidiaConfig = { ...this.nvidiaConfig, ...config };
    if (config.serverUrl || config.enabled) {
      this.initNvidiaClient();
    }
  }

  /**
   * Generate an answer using NVIDIA RAG server with streaming support.
   * Supports agentic RAG, citations, metrics, and multimodal queries.
   */
  async generateNvidia(options: RagGenerateOptions): Promise<RagGenerateResult> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const messages: PromptRequest['messages'] = [];
    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.query });

    const request: PromptRequest = {
      messages,
      use_knowledge_base: options.useKnowledgeBase ?? true,
      temperature: options.temperature ?? 0.2,
      top_p: options.topP ?? 0.7,
      max_tokens: options.maxTokens ?? 1024,
      reranker_top_k: options.rerankerTopK ?? 10,
      vdb_top_k: options.vdbTopK ?? 100,
      vdb_endpoint: this.nvidiaConfig.defaultVdbEndpoint,
      collection_names: options.collectionNames ?? [this.nvidiaConfig.defaultCollection ?? 'multimodal_data'],
      enable_query_rewriting: options.enableQueryRewriting ?? false,
      enable_reranker: options.enableReranker ?? true,
      enable_guardrails: options.enableGuardrails ?? false,
      enable_citations: options.enableCitations ?? true,
      enable_filter_generator: options.enableFilterGenerator ?? false,
      filter_expr: options.filterExpr ?? '',
      confidence_threshold: options.confidenceThreshold ?? 0,
      agentic: options.agentic ?? false,
      model: options.model ?? this.nvidiaConfig.defaultModel,
      llm_endpoint: this.nvidiaConfig.defaultLlmEndpoint || undefined,
      embedding_model: this.nvidiaConfig.defaultEmbeddingModel,
      embedding_endpoint: this.nvidiaConfig.defaultEmbeddingEndpoint || undefined,
      reranker_model: this.nvidiaConfig.defaultRerankerModel,
      reranker_endpoint: this.nvidiaConfig.defaultRerankerEndpoint || undefined,
      vlm_model: this.nvidiaConfig.defaultVlmModel,
      vlm_endpoint: this.nvidiaConfig.defaultVlmEndpoint || undefined,
    };

    const response = await this.nvidiaClient.generate(request);

    const content = response.choices[0]?.message?.content ?? '';
    const answer = typeof content === 'string' ? content : content.map(c => c.type === 'text' ? c.text : '').join('');
    return {
      answer,
      citations: response.citations ?? undefined,
      metrics: response.metrics ?? undefined,
      eventType: response.event_type ?? undefined,
      stage: response.stage ?? undefined,
    };
  }

  /**
   * Generate an answer with streaming callbacks for real-time updates.
   * Returns the full result after streaming completes.
   */
  async generateNvidiaStream(options: RagGenerateOptions, callbacks: StreamingCallbacks = {}): Promise<RagGenerateResult> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const messages: PromptRequest['messages'] = [];
    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    messages.push({ role: 'user', content: options.query });

    const request: PromptRequest = {
      messages,
      use_knowledge_base: options.useKnowledgeBase ?? true,
      temperature: options.temperature ?? 0.2,
      top_p: options.topP ?? 0.7,
      max_tokens: options.maxTokens ?? 1024,
      reranker_top_k: options.rerankerTopK ?? 10,
      vdb_top_k: options.vdbTopK ?? 100,
      vdb_endpoint: this.nvidiaConfig.defaultVdbEndpoint,
      collection_names: options.collectionNames ?? [this.nvidiaConfig.defaultCollection ?? 'multimodal_data'],
      enable_query_rewriting: options.enableQueryRewriting ?? false,
      enable_reranker: options.enableReranker ?? true,
      enable_guardrails: options.enableGuardrails ?? false,
      enable_citations: options.enableCitations ?? true,
      enable_filter_generator: options.enableFilterGenerator ?? false,
      filter_expr: options.filterExpr ?? '',
      confidence_threshold: options.confidenceThreshold ?? 0,
      agentic: options.agentic ?? false,
      model: options.model ?? this.nvidiaConfig.defaultModel,
      llm_endpoint: this.nvidiaConfig.defaultLlmEndpoint || undefined,
      embedding_model: this.nvidiaConfig.defaultEmbeddingModel,
      embedding_endpoint: this.nvidiaConfig.defaultEmbeddingEndpoint || undefined,
      reranker_model: this.nvidiaConfig.defaultRerankerModel,
      reranker_endpoint: this.nvidiaConfig.defaultRerankerEndpoint || undefined,
      vlm_model: this.nvidiaConfig.defaultVlmModel,
      vlm_endpoint: this.nvidiaConfig.defaultVlmEndpoint || undefined,
      enable_streaming: true,
    };

    let fullAnswer = '';
    let citations: Citations | undefined;
    let metrics: Metrics | undefined;
    let eventType: string | undefined;
    let stage: string | undefined;

    try {
      for await (const chunk of this.nvidiaClient.generateStream(request)) {
        const delta = chunk.choices[0]?.delta;

        if (delta?.content) {
          fullAnswer += delta.content;
          callbacks.onContent?.(delta.content);
        }

        if (delta?.reasoning_content) {
          callbacks.onReasoning?.(delta.reasoning_content);
        }

        if (chunk.citations && !citations) {
          citations = chunk.citations;
          callbacks.onCitations?.(chunk.citations);
        }

        if (chunk.metrics) {
          metrics = chunk.metrics;
          callbacks.onMetrics?.(chunk.metrics);
        }

        if (chunk.event_type) {
          eventType = chunk.event_type;
        }

        if (chunk.stage) {
          stage = chunk.stage;
          callbacks.onStage?.(chunk.stage, chunk.event_type ?? '');
        }

        if (chunk.choices[0]?.finish_reason === 'stop') {
          break;
        }
      }

      const result: RagGenerateResult = {
        answer: fullAnswer,
        citations,
        metrics,
        eventType,
        stage,
      };

      callbacks.onComplete?.(result);
      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      callbacks.onError?.(err);
      throw err;
    }
  }

  /**
   * Search for relevant documents using NVIDIA RAG server.
   * Returns citations with scores and metadata.
   */
  async searchNvidia(
    query: string,
    options: {
      collectionNames?: string[];
      rerankerTopK?: number;
      vdbTopK?: number;
      enableReranker?: boolean;
      enableQueryRewriting?: boolean;
      filterExpr?: string | Record<string, unknown>[];
      confidenceThreshold?: number;
    } = {}
  ): Promise<Citations> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const request: DocumentSearchRequest = {
      query,
      reranker_top_k: options.rerankerTopK ?? 10,
      vdb_top_k: options.vdbTopK ?? 100,
      vdb_endpoint: this.nvidiaConfig.defaultVdbEndpoint,
      collection_names: options.collectionNames ?? [this.nvidiaConfig.defaultCollection ?? 'multimodal_data'],
      enable_query_rewriting: options.enableQueryRewriting ?? false,
      enable_reranker: options.enableReranker ?? true,
      enable_filter_generator: false,
      embedding_model: this.nvidiaConfig.defaultEmbeddingModel,
      embedding_endpoint: this.nvidiaConfig.defaultEmbeddingEndpoint,
      reranker_model: this.nvidiaConfig.defaultRerankerModel,
      reranker_endpoint: this.nvidiaConfig.defaultRerankerEndpoint || undefined,
      filter_expr: options.filterExpr ?? '',
      confidence_threshold: options.confidenceThreshold ?? 0,
      enable_citations: true,
    };

    return this.nvidiaClient.search(request);
  }

  /**
   * Get document summary from NVIDIA RAG server.
   */
  async getSummaryNvidia(
    collectionName: string,
    fileName: string,
    blocking = false,
    timeout = 300
  ): Promise<SummaryResponse> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    return this.nvidiaClient.getSummary(collectionName, fileName, blocking, timeout);
  }

  /**
   * Get NVIDIA RAG server configuration.
   */
  async getConfigurationNvidia(): Promise<ConfigurationResponse> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    return this.nvidiaClient.getConfiguration();
  }

  /**
   * Check NVIDIA RAG server health.
   */
  async healthCheckNvidia(checkDependencies = false): Promise<RAGHealthResponse> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    return this.nvidiaClient.healthCheck(checkDependencies);
  }

  /**
   * Get metrics from NVIDIA RAG server.
   */
  async getMetricsNvidia(): Promise<Record<string, unknown>> {
    if (!this.isNvidiaEnabled() || !this.nvidiaClient) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    return this.nvidiaClient.getMetrics();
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