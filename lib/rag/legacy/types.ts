/**
 * Legacy RAG Types - DEPRECATED
 * Use Native RAG types from lib/rag/index.ts instead
 */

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
  sourceResult?: any;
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
  metrics?: any;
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