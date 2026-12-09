/**
 * Reranking for RAG system.
 * Supports cross-encoder reranking via free models and heuristic scoring.
 */

import { safeFetch } from '@/lib/security';
import type { RetrievalResult } from './retrieval';

export type RerankerType = 'cross-encoder' | 'heuristic' | 'none';

interface RerankerConfig {
  type: RerankerType;
  model?: string;
  topK?: number;
  threshold?: number;
  heuristicWeights?: HeuristicWeights;
}

interface HeuristicWeights {
  recency: number;
  sourceAuthority: number;
  chunkPosition: number;
  length: number;
  keywordMatch: number;
  semanticSimilarity: number;
}

interface RerankResult {
  id: string;
  document: string;
  metadata: Record<string, unknown>;
  originalScore: number;
  rerankScore: number;
  rerankReason?: string;
  denseScore?: number;
  sparseScore?: number;
  keywordScore?: number;
}

const DEFAULT_HEURISTIC_WEIGHTS: HeuristicWeights = {
  recency: 0.15,
  sourceAuthority: 0.20,
  chunkPosition: 0.10,
  length: 0.10,
  keywordMatch: 0.25,
  semanticSimilarity: 0.20,
};

const DEFAULT_CONFIG: RerankerConfig = {
  type: 'heuristic',
  topK: 10,
  threshold: 0.0,
  heuristicWeights: DEFAULT_HEURISTIC_WEIGHTS,
};

const SOURCE_AUTHORITY: Record<string, number> = {
  'github.com': 0.9,
  'docs.': 0.85,
  'api.': 0.8,
  'stackoverflow.com': 0.75,
  'wikipedia.org': 0.7,
  'arxiv.org': 0.85,
  'github.io': 0.7,
  'medium.com': 0.6,
  'blog.': 0.5,
  'default': 0.5,
};

function getSourceAuthority(source: string): number {
  const lower = source.toLowerCase();
  for (const [domain, score] of Object.entries(SOURCE_AUTHORITY)) {
    if (lower.includes(domain)) return score;
  }
  return SOURCE_AUTHORITY.default;
}

function calculateRecencyScore(createdAt: string | number | Date | undefined): number {
  if (!createdAt) return 0.5;
  const date = new Date(createdAt);
  const now = Date.now();
  const ageMs = now - date.getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  
  if (ageDays < 1) return 1.0;
  if (ageDays < 7) return 0.9;
  if (ageDays < 30) return 0.8;
  if (ageDays < 90) return 0.7;
  if (ageDays < 365) return 0.5;
  return 0.3;
}

function calculateChunkPositionScore(chunkIndex: number, totalChunks?: number): number {
  if (totalChunks && totalChunks > 1) {
    return 1 - (chunkIndex / (totalChunks - 1)) * 0.3;
  }
  return chunkIndex === 0 ? 1.0 : Math.max(0.7, 1 - chunkIndex * 0.1);
}

function calculateLengthScore(text: string, optimalLength = 500): number {
  const length = text.length;
  if (length < 100) return 0.3;
  if (length < optimalLength) return 0.5 + (length / optimalLength) * 0.3;
  if (length < optimalLength * 2) return 0.8;
  return Math.max(0.5, 1 - (length - optimalLength * 2) / (optimalLength * 4));
}

function calculateKeywordMatchScore(query: string, text: string): number {
  const queryTerms = query.toLowerCase().split(/\s+/).filter(t => t.length > 2);
  if (queryTerms.length === 0) return 0;
  
  const textLower = text.toLowerCase();
  let matches = 0;
  for (const term of queryTerms) {
    const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
    const found = textLower.match(regex);
    if (found) matches += found.length;
  }
  
  return Math.min(1, matches / queryTerms.length);
}

class CrossEncoderReranker {
  private model: string;
  private baseUrl: string;
  private apiKey: string;

  constructor(model: string = 'nvidia/llama-nemotron-rerank-1b-v2:free') {
    this.model = model;
    this.baseUrl = 'https://api.kilo.ai/v1';
    this.apiKey = process.env.KILO_API_KEY ?? '';
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async rerank(query: string, results: RetrievalResult[], topK: number): Promise<RerankResult[]> {
    if (!this.isAvailable()) {
      throw new Error('Cross-encoder reranker not available (KILO_API_KEY required)');
    }

    const pairs = results.map(r => [query, r.document]);
    
    const response = await safeFetch(`${this.baseUrl}/rerank`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        query,
        documents: results.map(r => r.document),
        top_k: topK,
        return_documents: false,
      }),
    });

    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`Cross-encoder rerank error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    const reranked: RerankResult[] = [];

    if (data.results) {
      for (const item of data.results) {
        const original = results[item.index];
        if (original) {
          reranked.push({
            id: original.id,
            document: original.document,
            metadata: original.metadata,
            originalScore: original.score,
            rerankScore: item.score,
            rerankReason: `cross-encoder: ${item.score.toFixed(4)}`,
          });
        }
      }
    }

    return reranked;
  }
}

class HeuristicReranker {
  private weights: HeuristicWeights;

  constructor(weights: HeuristicWeights = DEFAULT_HEURISTIC_WEIGHTS) {
    this.weights = weights;
  }

  rerank(query: string, results: RetrievalResult[], topK: number): RerankResult[] {
    const reranked: RerankResult[] = [];

    const totalChunksMap = new Map<string, number>();
    for (const r of results) {
      const source = r.metadata.source as string;
      if (!totalChunksMap.has(source)) {
        let count = 0;
        for (const r2 of results) {
          if (r2.metadata.source === source) count++;
        }
        totalChunksMap.set(source, count);
      }
    }

    for (const result of results) {
      const metadata = result.metadata;
      const source = (metadata.source as string) ?? '';
      const chunkIndex = (metadata.chunkIndex as number) ?? 0;
      const createdAt = metadata.createdAt as string | number | Date | undefined;
      const totalChunks = totalChunksMap.get(source);

      const scores = {
        recency: calculateRecencyScore(createdAt),
        sourceAuthority: getSourceAuthority(source),
        chunkPosition: calculateChunkPositionScore(chunkIndex, totalChunks),
        length: calculateLengthScore(result.document),
        keywordMatch: calculateKeywordMatchScore(query, result.document),
        semanticSimilarity: result.score,
      };

      let rerankScore = 0;
      for (const [key, weight] of Object.entries(this.weights)) {
        rerankScore += scores[key as keyof HeuristicWeights] * weight;
      }

      const reasons = Object.entries(scores)
        .filter(([, v]) => v > 0.5)
        .map(([k, v]) => `${k}:${v.toFixed(2)}`)
        .join(', ');

      reranked.push({
        id: result.id,
        document: result.document,
        metadata: result.metadata,
        originalScore: result.score,
        rerankScore,
        rerankReason: `heuristic(${rerankScore.toFixed(4)}) [${reasons}]`,
      });
    }

    reranked.sort((a, b) => b.rerankScore - a.rerankScore);
    return reranked.slice(0, topK);
  }

  updateWeights(weights: Partial<HeuristicWeights>): void {
    this.weights = { ...this.weights, ...weights };
  }

  getWeights(): HeuristicWeights {
    return { ...this.weights };
  }
}

class RerankerManager {
  private crossEncoder: CrossEncoderReranker | null = null;
  private heuristic: HeuristicReranker;
  private config: RerankerConfig = DEFAULT_CONFIG;

  constructor() {
    this.heuristic = new HeuristicReranker(DEFAULT_HEURISTIC_WEIGHTS);
    this.initializeCrossEncoder();
  }

  private initializeCrossEncoder(): void {
    if (process.env.KILO_API_KEY) {
      this.crossEncoder = new CrossEncoderReranker();
    }
  }

  setConfig(config: Partial<RerankerConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.heuristicWeights) {
      this.heuristic.updateWeights(config.heuristicWeights);
    }
  }

  getConfig(): RerankerConfig {
    return { ...this.config };
  }

  async rerank(query: string, results: RetrievalResult[]): Promise<RerankResult[]> {
    const topK = this.config.topK ?? results.length;
    const filtered = results.filter(r => r.score >= (this.config.threshold ?? 0));

    switch (this.config.type) {
      case 'cross-encoder':
        if (this.crossEncoder?.isAvailable()) {
          try {
            return await this.crossEncoder.rerank(query, filtered, topK);
          } catch (e) {
            console.warn('[reranker] Cross-encoder failed, falling back to heuristic:', e);
          }
        }
        return this.heuristic.rerank(query, filtered, topK);

      case 'heuristic':
      default:
        return this.heuristic.rerank(query, filtered, topK);
    }
  }

  isCrossEncoderAvailable(): boolean {
    return this.crossEncoder?.isAvailable() ?? false;
  }
}

let defaultReranker: RerankerManager | null = null;

function getDefaultReranker(): RerankerManager {
  if (!defaultReranker) defaultReranker = new RerankerManager();
  return defaultReranker;
}

function createReranker(config?: Partial<RerankerConfig>): RerankerManager {
  const reranker = new RerankerManager();
  if (config) reranker.setConfig(config);
  return reranker;
}

export { RerankerManager, CrossEncoderReranker, HeuristicReranker, getDefaultReranker, createReranker };
export type { RerankerConfig, RerankResult, HeuristicWeights };