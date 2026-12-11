import { RagStore } from './store';
import { NvidiaRagClient } from './nvidia-client';
import { DEFAULT_NATIVE_CONFIG, type NvidiaRagConfig } from './config';
import { addChunk, addChunks, getChunk, removeChunk, removeSource, setEmbedding, getStats, clear, listChunks } from './ingestion';
import { search, keywordSearch, listChunks as searchListChunks } from './search';
import { generate, streamPrompt, prompt } from './generation';
import type {
  RagChunk,
  RagSearchResult,
  RagGenerateOptions,
  RagGenerateResult,
  StreamingCallbacks,
} from './types';

export class RagSystem {
  private store: RagStore;
  private nvidiaClient: NvidiaRagClient;

  constructor(config?: Partial<NvidiaRagConfig>) {
    this.store = new RagStore();
    this.nvidiaClient = new NvidiaRagClient({ ...DEFAULT_NATIVE_CONFIG, ...config });
  }

  getStore(): RagStore {
    return this.store;
  }

  getNvidiaClient(): NvidiaRagClient {
    return this.nvidiaClient;
  }

  isNvidiaEnabled(): boolean {
    return this.nvidiaClient.isEnabled();
  }

  getNvidiaConfig(): NvidiaRagConfig {
    return this.nvidiaClient.getConfig();
  }

  setNvidiaConfig(config: Partial<NvidiaRagConfig>): void {
    this.nvidiaClient.updateConfig(config);
  }

  async addChunk(text: string, source: string, sourceId?: string, tags: string[] = [], embedding?: number[]): Promise<RagChunk> {
    return addChunk(this.store, text, source, sourceId, tags, embedding);
  }

  async addChunks(chunks: { text: string; source: string; sourceId?: string; tags?: string[]; embedding?: number[] }[]): Promise<RagChunk[]> {
    return addChunks(this.store, chunks);
  }

  async getChunk(id: string): Promise<RagChunk | undefined> {
    return getChunk(this.store, id);
  }

  async listChunks(filter?: { source?: string; tag?: string }): Promise<RagChunk[]> {
    return listChunks(this.store, filter);
  }

  async removeChunk(id: string): Promise<boolean> {
    return removeChunk(this.store, id);
  }

  async removeSource(source: string): Promise<number> {
    return removeSource(this.store, source);
  }

  async setEmbedding(chunkId: string, embedding: number[]): Promise<void> {
    return setEmbedding(this.store, chunkId, embedding);
  }

  async search(queryEmbedding: number[], limit: number = 5, minScore: number = 0.3): Promise<{ chunk: RagChunk; score: number }[]> {
    return search(this.store.getEmbeddings(), this.store.getChunks(), queryEmbedding, limit, minScore);
  }

  async keywordSearch(query: string, limit: number = 5): Promise<RagChunk[]> {
    return keywordSearch(this.store.getChunks(), query, limit);
  }

  async getStats(): Promise<{ totalChunks: number; totalEmbeddings: number; sources: string[] }> {
    return getStats(this.store);
  }

  async clear(): Promise<void> {
    return clear(this.store);
  }

  async generateNvidia(options: RagGenerateOptions): Promise<RagGenerateResult> {
    return generate(this.nvidiaClient, options);
  }

  async generateNvidiaStream(options: RagGenerateOptions, callbacks: StreamingCallbacks = {}): Promise<RagGenerateResult> {
    return streamPrompt(this.nvidiaClient, options, callbacks);
  }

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
  ) {
    if (!this.isNvidiaEnabled()) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const client = this.nvidiaClient.getClient()!;
    return client.search({
      query,
      reranker_top_k: options.rerankerTopK ?? 10,
      vdb_top_k: options.vdbTopK ?? 100,
      vdb_endpoint: this.nvidiaClient.getDefaultVdbEndpoint(),
      collection_names: options.collectionNames ?? [this.nvidiaClient.getDefaultCollection()],
      enable_query_rewriting: options.enableQueryRewriting ?? false,
      enable_reranker: options.enableReranker ?? true,
      enable_filter_generator: false,
      embedding_model: this.nvidiaClient.getDefaultEmbeddingModel(),
      embedding_endpoint: this.nvidiaClient.getDefaultEmbeddingEndpoint(),
      reranker_model: this.nvidiaClient.getDefaultRerankerModel(),
      reranker_endpoint: this.nvidiaClient.getDefaultRerankerEndpoint() || undefined,
      filter_expr: options.filterExpr ?? '',
      confidence_threshold: options.confidenceThreshold ?? 0,
      enable_citations: true,
    });
  }

  async getSummaryNvidia(
    collectionName: string,
    fileName: string,
    blocking = false,
    timeout = 300
  ) {
    if (!this.isNvidiaEnabled()) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const client = this.nvidiaClient.getClient()!;
    return client.getSummary(collectionName, fileName, blocking, timeout);
  }

  async getConfigurationNvidia() {
    if (!this.isNvidiaEnabled()) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const client = this.nvidiaClient.getClient()!;
    return client.getConfiguration();
  }

  async healthCheckNvidia(checkDependencies = false) {
    if (!this.isNvidiaEnabled()) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const client = this.nvidiaClient.getClient()!;
    return client.healthCheck(checkDependencies);
  }

  async getMetricsNvidia() {
    if (!this.isNvidiaEnabled()) {
      throw new Error('NVIDIA RAG is not enabled. Set NVIDIA_RAG_ENABLED=true and configure NVIDIA_RAG_SERVER_URL.');
    }

    const client = this.nvidiaClient.getClient()!;
    return client.getMetrics();
  }
}

export const ragSystem = new RagSystem();