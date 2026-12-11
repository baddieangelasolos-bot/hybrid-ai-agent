import type { ChainResponse, Citations, Metrics, SourceResult } from '../nvidia-rag-client';

export interface RagChunk {
  id: string;
  text: string;
  embedding?: number[];
  source: string;
  sourceId?: string;
  createdAt: number;
  tags: string[];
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

export type { ChainResponse, Citations, Metrics, SourceResult };