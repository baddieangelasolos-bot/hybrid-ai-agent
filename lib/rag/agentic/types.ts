import { RetrievalResult } from '../retrieval';
import { RerankResult } from '../reranking';

export type { RerankResult } from '../reranking';

export interface QueryPlan {
  originalQuery: string;
  subQueries: SubQuery[];
  strategy: 'parallel' | 'sequential' | 'adaptive';
  estimatedSteps: number;
}

export interface SubQuery {
  id: string;
  query: string;
  type: 'fact' | 'comparison' | 'summary' | 'exploration' | 'verification';
  priority: number;
  dependsOn?: string[];
  expectedSources?: string[];
}

export interface RetrievalStep {
  subQueryId: string;
  query: string;
  results: RetrievalResult[];
  rerankedResults: RerankResult[];
  timestamp: number;
}

export interface SynthesisResult {
  answer: string;
  citations: Citation[];
  confidence: number;
  reasoning: string;
  steps: RetrievalStep[];
  metadata: {
    totalRetrieved: number;
    totalReranked: number;
    totalCited: number;
    processingTimeMs: number;
  };
}

export interface Citation {
  id: string;
  documentId: string;
  text: string;
  source: string;
  chunkIndex: number;
  score: number;
  metadata: Record<string, unknown>;
}

export interface AgenticConfig {
  maxSteps: number;
  maxSubQueries: number;
  retrievalTopK: number;
  rerankTopK: number;
  synthesisMaxTokens: number;
  enableSelfCorrection: boolean;
  selfCorrectionThreshold: number;
  maxSelfCorrectionAttempts: number;
  plannerModel?: string;
  synthesizerModel?: string;
}

export interface VerificationResult {
  isSupported: boolean;
  confidence: number;
  missingInfo: string[];
  contradictoryInfo: string[];
  suggestedQueries: string[];
}

export const DEFAULT_CONFIG: AgenticConfig = {
  maxSteps: 5,
  maxSubQueries: 3,
  retrievalTopK: 20,
  rerankTopK: 10,
  synthesisMaxTokens: 2048,
  enableSelfCorrection: true,
  selfCorrectionThreshold: 0.7,
  maxSelfCorrectionAttempts: 2,
};