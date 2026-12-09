/**
 * Agentic RAG system.
 * Implements query planning, multi-step retrieval, synthesis with citations, and self-correction loop.
 */

import { generateEmbedding } from './embeddings';
import { HybridRetriever, RetrievalResult, RetrievalContext } from './retrieval';
import { RerankerManager, RerankResult } from './reranking';
import { safeFetch } from '@/lib/security';

interface QueryPlan {
  originalQuery: string;
  subQueries: SubQuery[];
  strategy: 'parallel' | 'sequential' | 'adaptive';
  estimatedSteps: number;
}

interface SubQuery {
  id: string;
  query: string;
  type: 'fact' | 'comparison' | 'summary' | 'exploration' | 'verification';
  priority: number;
  dependsOn?: string[];
  expectedSources?: string[];
}

interface RetrievalStep {
  subQueryId: string;
  query: string;
  results: RetrievalResult[];
  rerankedResults: RerankResult[];
  timestamp: number;
}

interface SynthesisResult {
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

interface Citation {
  id: string;
  documentId: string;
  text: string;
  source: string;
  chunkIndex: number;
  score: number;
  metadata: Record<string, unknown>;
}

interface AgenticConfig {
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

interface VerificationResult {
  isSupported: boolean;
  confidence: number;
  missingInfo: string[];
  contradictoryInfo: string[];
  suggestedQueries: string[];
}

const DEFAULT_CONFIG: AgenticConfig = {
  maxSteps: 5,
  maxSubQueries: 3,
  retrievalTopK: 20,
  rerankTopK: 10,
  synthesisMaxTokens: 2048,
  enableSelfCorrection: true,
  selfCorrectionThreshold: 0.7,
  maxSelfCorrectionAttempts: 2,
};

class QueryPlanner {
  private model: string;

  constructor(model?: string) {
    this.model = model ?? 'kilo-auto/free';
  }

  async plan(query: string, context?: string): Promise<QueryPlan> {
    const subQueries = await this.decomposeQuery(query);
    const strategy = this.determineStrategy(subQueries);
    
    return {
      originalQuery: query,
      subQueries,
      strategy,
      estimatedSteps: subQueries.length,
    };
  }

  private async decomposeQuery(query: string): Promise<SubQuery[]> {
    const lower = query.toLowerCase();
    const subQueries: SubQuery[] = [];
    
    if (lower.includes('compare') || lower.includes('vs') || lower.includes('versus') || lower.includes('difference')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Compare and contrast: ${query}`,
        type: 'comparison',
        priority: 1,
      });
    }
    
    if (lower.includes('summary') || lower.includes('summarize') || lower.includes('overview')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Provide a comprehensive summary of: ${query}`,
        type: 'summary',
        priority: 1,
      });
    }
    
    if (lower.includes('how') || lower.includes('why') || lower.includes('what') || lower.includes('when') || lower.includes('who')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: query,
        type: 'fact',
        priority: 2,
      });
    }
    
    if (lower.includes('latest') || lower.includes('recent') || lower.includes('current') || lower.includes('2024') || lower.includes('2025')) {
      subQueries.push({
        id: crypto.randomUUID(),
        query: `Latest information about: ${query}`,
        type: 'exploration',
        priority: 1,
      });
    }
    
    if (subQueries.length === 0) {
      subQueries.push({
        id: crypto.randomUUID(),
        query,
        type: 'fact',
        priority: 1,
      });
    }
    
    return subQueries.slice(0, 3);
  }

  private determineStrategy(subQueries: SubQuery[]): 'parallel' | 'sequential' | 'adaptive' {
    const hasDependencies = subQueries.some(q => q.dependsOn && q.dependsOn.length > 0);
    if (hasDependencies) return 'sequential';
    if (subQueries.length > 1) return 'parallel';
    return 'adaptive';
  }
}

class Synthesizer {
  private model: string;
  private apiKey: string;
  private baseUrl: string;

  constructor(model?: string) {
    this.model = model ?? 'kilo-auto/free';
    this.apiKey = process.env.KILO_API_KEY ?? '';
    this.baseUrl = 'https://api.kilo.ai/v1';
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async synthesize(
    query: string,
    rerankedResults: RerankResult[],
    plan: QueryPlan,
    previousAnswer?: string
  ): Promise<SynthesisResult> {
    const startTime = Date.now();
    
    const citations = this.buildCitations(rerankedResults);
    const context = this.buildContext(rerankedResults);
    
    let answer: string;
    let reasoning: string;
    let confidence: number;

    if (this.isAvailable()) {
      const result = await this.callSynthesizerModel(query, context, plan, previousAnswer);
      answer = result.answer;
      reasoning = result.reasoning;
      confidence = result.confidence;
    } else {
      const result = this.fallbackSynthesize(query, rerankedResults, plan);
      answer = result.answer;
      reasoning = result.reasoning;
      confidence = result.confidence;
    }

    const steps: RetrievalStep[] = [];
    const allReranked: RerankResult[] = [];
    for (const r of rerankedResults) {
      allReranked.push(r);
    }

    return {
      answer,
      citations,
      confidence,
      reasoning,
      steps,
      metadata: {
        totalRetrieved: rerankedResults.length,
        totalReranked: rerankedResults.length,
        totalCited: citations.length,
        processingTimeMs: Date.now() - startTime,
      },
    };
  }

  private buildCitations(results: RerankResult[]): Citation[] {
    return results.slice(0, 10).map((r, i) => ({
      id: `cite-${i + 1}`,
      documentId: r.id,
      text: r.document.slice(0, 500),
      source: (r.metadata.source as string) ?? 'unknown',
      chunkIndex: (r.metadata.chunkIndex as number) ?? 0,
      score: r.rerankScore,
      metadata: r.metadata,
    }));
  }

  private buildContext(results: RerankResult[]): string {
    return results
      .slice(0, 10)
      .map((r, i) => `[${i + 1}] Source: ${r.metadata.source ?? 'unknown'}\n${r.document}`)
      .join('\n\n---\n\n');
  }

  private async callSynthesizerModel(
    query: string,
    context: string,
    plan: QueryPlan,
    previousAnswer?: string
  ): Promise<{ answer: string; reasoning: string; confidence: number }> {
    const systemPrompt = `You are an expert research assistant. Synthesize a comprehensive answer using ONLY the provided context. 
Cite sources using [1], [2], etc. format. Be precise, accurate, and acknowledge uncertainty.
If the context doesn't contain enough information, state that clearly.`;

    const userPrompt = `Query: ${query}

Research Plan: ${plan.subQueries.map(q => `- ${q.query}`).join('\n')}

Context:
${context}

${previousAnswer ? `Previous Answer (for correction):\n${previousAnswer}\n\n` : ''}
Provide your answer with citations and reasoning.`;

    const response = await safeFetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.2,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      throw new Error(`Synthesizer error: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    
    return {
      answer: content,
      reasoning: 'Generated via LLM synthesis',
      confidence: 0.85,
    };
  }

  private fallbackSynthesize(
    query: string,
    results: RerankResult[],
    plan: QueryPlan
  ): { answer: string; reasoning: string; confidence: number } {
    if (results.length === 0) {
      return {
        answer: 'I could not find relevant information to answer your query.',
        reasoning: 'No retrieval results found',
        confidence: 0.1,
      };
    }

    const topResults = results.slice(0, 5);
    const answer = `Based on the retrieved documents, here's what I found:\n\n` +
      topResults.map((r, i) => `[${i + 1}] ${r.document.slice(0, 300)}...`).join('\n\n') +
      `\n\nSources: ${topResults.map((r, i) => `[${i + 1}] ${r.metadata.source}`).join(', ')}`;

    return {
      answer,
      reasoning: 'Fallback synthesis using top retrieved results',
      confidence: 0.6,
    };
  }
}

class Verifier {
  private model: string;
  private apiKey: string;
  private baseUrl: string;

  constructor(model?: string) {
    this.model = model ?? 'kilo-auto/free';
    this.apiKey = process.env.KILO_API_KEY ?? '';
    this.baseUrl = 'https://api.kilo.ai/v1';
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async verify(
    query: string,
    answer: string,
    citations: Citation[]
  ): Promise<VerificationResult> {
    if (!this.isAvailable()) {
      return this.fallbackVerify(query, answer, citations);
    }

    const context = citations.map(c => `[${c.id}] ${c.text}`).join('\n\n');
    
    const response = await safeFetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          {
            role: 'system',
            content: `You are a fact-checker. Verify if the answer is supported by the citations.
Return JSON with: isSupported (boolean), confidence (0-1), missingInfo (string[]), contradictoryInfo (string[]), suggestedQueries (string[]).`
          },
          {
            role: 'user',
            content: `Query: ${query}\n\nAnswer: ${answer}\n\nCitations:\n${context}`
          }
        ],
        temperature: 0.1,
        max_tokens: 1024,
      }),
    });

    if (!response.ok) {
      return this.fallbackVerify(query, answer, citations);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content ?? '{}';
    
    try {
      return JSON.parse(content);
    } catch {
      return this.fallbackVerify(query, answer, citations);
    }
  }

  private fallbackVerify(
    query: string,
    answer: string,
    citations: Citation[]
  ): VerificationResult {
    const hasCitations = citations.length > 0;
    const answerLength = answer.length;
    
    return {
      isSupported: hasCitations && answerLength > 50,
      confidence: hasCitations ? 0.7 : 0.3,
      missingInfo: hasCitations ? [] : ['No supporting citations found'],
      contradictoryInfo: [],
      suggestedQueries: hasCitations ? [] : ['Try a more specific query', 'Check if documents are indexed'],
    };
  }
}

class AgenticRAG {
  private retriever: HybridRetriever;
  private reranker: RerankerManager;
  private planner: QueryPlanner;
  private synthesizer: Synthesizer;
  private verifier: Verifier;
  private config: AgenticConfig;

  constructor(
    retriever: HybridRetriever,
    reranker: RerankerManager,
    config: Partial<AgenticConfig> = {}
  ) {
    this.retriever = retriever;
    this.reranker = reranker;
    this.planner = new QueryPlanner(config.plannerModel);
    this.synthesizer = new Synthesizer(config.synthesizerModel);
    this.verifier = new Verifier(config.synthesizerModel);
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async query(userQuery: string, collections?: string[]): Promise<SynthesisResult> {
    const startTime = Date.now();
    let currentAnswer: string | undefined;
    let attempts = 0;
    let allSteps: RetrievalStep[] = [];
    let allReranked: RerankResult[] = [];

    const plan = await this.planner.plan(userQuery);
    
    while (attempts <= this.config.maxSelfCorrectionAttempts) {
      const stepResults = await this.executePlan(plan, collections);
      allSteps.push(...stepResults);
      
      for (const step of stepResults) {
        allReranked.push(...step.rerankedResults);
      }

      const synthesis = await this.synthesizer.synthesize(
        userQuery,
        allReranked,
        plan,
        currentAnswer
      );

      currentAnswer = synthesis.answer;

      if (!this.config.enableSelfCorrection || attempts >= this.config.maxSelfCorrectionAttempts) {
        return {
          ...synthesis,
          steps: allSteps,
          metadata: {
            ...synthesis.metadata,
            processingTimeMs: Date.now() - startTime,
          },
        };
      }

      const verification = await this.verifier.verify(userQuery, currentAnswer, synthesis.citations);
      
      if (verification.isSupported && verification.confidence >= this.config.selfCorrectionThreshold) {
        return {
          ...synthesis,
          steps: allSteps,
          metadata: {
            ...synthesis.metadata,
            processingTimeMs: Date.now() - startTime,
          },
        };
      }

      if (verification.suggestedQueries.length > 0) {
        const correctionPlan = await this.planner.plan(verification.suggestedQueries[0]);
        plan.subQueries.push(...correctionPlan.subQueries);
      }

      attempts++;
    }

    const finalSynthesis = await this.synthesizer.synthesize(userQuery, allReranked, plan, currentAnswer);
    return {
      ...finalSynthesis,
      steps: allSteps,
      metadata: {
        ...finalSynthesis.metadata,
        processingTimeMs: Date.now() - startTime,
      },
    };
  }

  private async executePlan(plan: QueryPlan, collections?: string[]): Promise<RetrievalStep[]> {
    const steps: RetrievalStep[] = [];

    if (plan.strategy === 'parallel') {
      const promises = plan.subQueries.map(async (subQuery) => {
        const context: RetrievalContext = {
          query: subQuery.query,
          filters: subQuery.expectedSources ? { source: { '$in': subQuery.expectedSources } } : undefined,
          collections,
        };
        
        const queryEmbedding = await generateEmbedding(subQuery.query);
        context.queryEmbedding = queryEmbedding;

        const results = await this.retriever.search(context);
        const reranked = await this.reranker.rerank(subQuery.query, results);

        return {
          subQueryId: subQuery.id,
          query: subQuery.query,
          results,
          rerankedResults: reranked.slice(0, this.config.rerankTopK),
          timestamp: Date.now(),
        } as RetrievalStep;
      });

      const results = await Promise.all(promises);
      steps.push(...results);
    } else {
      for (const subQuery of plan.subQueries) {
        const context: RetrievalContext = {
          query: subQuery.query,
          filters: subQuery.expectedSources ? { source: { '$in': subQuery.expectedSources } } : undefined,
          collections,
        };
        
        const queryEmbedding = await generateEmbedding(subQuery.query);
        context.queryEmbedding = queryEmbedding;

        const results = await this.retriever.search(context);
        const reranked = await this.reranker.rerank(subQuery.query, results);

        steps.push({
          subQueryId: subQuery.id,
          query: subQuery.query,
          results,
          rerankedResults: reranked.slice(0, this.config.rerankTopK),
          timestamp: Date.now(),
        });
      }
    }

    return steps;
  }

  updateConfig(config: Partial<AgenticConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getConfig(): AgenticConfig {
    return { ...this.config };
  }
}

let defaultAgenticRAG: AgenticRAG | null = null;

async function getDefaultAgenticRAG(): Promise<AgenticRAG> {
  if (!defaultAgenticRAG) {
    const { getDefaultRetriever } = await import('./retrieval');
    const { getDefaultReranker } = await import('./reranking');
    const retriever = await getDefaultRetriever();
    const reranker = getDefaultReranker();
    defaultAgenticRAG = new AgenticRAG(retriever, reranker);
  }
  return defaultAgenticRAG;
}

function createAgenticRAG(
  retriever: HybridRetriever,
  reranker: RerankerManager,
  config?: Partial<AgenticConfig>
): AgenticRAG {
  return new AgenticRAG(retriever, reranker, config);
}

export { AgenticRAG, QueryPlanner, Synthesizer, Verifier, getDefaultAgenticRAG, createAgenticRAG };
export type { AgenticConfig, QueryPlan, SubQuery, RetrievalStep, SynthesisResult, Citation, VerificationResult };