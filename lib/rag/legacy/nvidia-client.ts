/**
 * Legacy NVIDIA RAG Client - DEPRECATED
 * Use Native RAG from lib/rag/index.ts instead
 */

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

export interface PromptRequest {
  messages: Array<{ role: string; content: string }>;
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

export interface DocumentSearchRequest {
  query: string;
  topK?: number;
  collections?: string[];
  filters?: Record<string, unknown>;
}

export interface ChainResponse {
  answer: string;
  citations: any[];
  context: string;
}

export interface Citations {
  sources: Array<{
    document: string;
    metadata: Record<string, unknown>;
    score: number;
  }>;
}

export interface Metrics {
  retrievalTimeMs: number;
  generationTimeMs: number;
  totalTimeMs: number;
}

export interface SourceResult {
  text: string;
  metadata: Record<string, unknown>;
  score: number;
}

export interface SummaryResponse {
  summary: string;
}

export interface ConfigurationResponse {
  config: NvidiaRagConfig;
}

export interface RAGHealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime: number;
}

class NvidiaRagClient {
  private config: NvidiaRagConfig | null = null;
  private initialized = false;

  async initialize(config: NvidiaRagConfig): Promise<void> {
    this.config = { ...config };
    this.initialized = true;
  }

  isEnabled(): boolean {
    return this.config?.enabled ?? false;
  }

  async prompt(request: PromptRequest): Promise<ChainResponse> {
    if (!this.isEnabled()) {
      return { answer: 'NVIDIA RAG not enabled', citations: [], context: '' };
    }
    // Placeholder - actual implementation would call NVIDIA RAG server
    return { answer: 'Response from NVIDIA RAG', citations: [], context: '' };
  }

  async *streamPrompt(request: PromptRequest): AsyncGenerator<string> {
    if (!this.isEnabled()) {
      yield 'NVIDIA RAG not enabled';
      return;
    }
    // Placeholder
    yield 'Streaming response...';
  }

  async searchDocuments(request: DocumentSearchRequest): Promise<SourceResult[]> {
    if (!this.isEnabled()) return [];
    return [];
  }

  async summarize(text: string): Promise<SummaryResponse> {
    if (!this.isEnabled()) return { summary: '' };
    return { summary: text.slice(0, 200) + '...' };
  }

  async getConfiguration(): Promise<ConfigurationResponse> {
    return { config: this.config! };
  }

  async healthCheck(): Promise<RAGHealthResponse> {
    return { status: 'healthy', version: '1.0.0', uptime: 0 };
  }
}

export const nvidiaRagClient = new NvidiaRagClient();