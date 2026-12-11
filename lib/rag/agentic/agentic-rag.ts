import { HybridRetriever } from '../retrieval';
import { RerankerManager } from '../reranking';
import { QueryPlanner } from './planner';
import { Synthesizer } from './synthesizer';
import { Verifier } from './verifier';
import { retrieveForQuery } from './retriever';
import {
  AgenticConfig,
  QueryPlan,
  SynthesisResult,
  RetrievalStep,
  RerankResult,
  DEFAULT_CONFIG,
} from './types';

export class AgenticRAG {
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
      const stepResults = await retrieveForQuery(plan, this.retriever, this.reranker, this.config, collections);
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

  updateConfig(config: Partial<AgenticConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getConfig(): AgenticConfig {
    return { ...this.config };
  }
}

let defaultAgenticRAG: AgenticRAG | null = null;

export async function getDefaultAgenticRAG(): Promise<AgenticRAG> {
  if (!defaultAgenticRAG) {
    const { getDefaultRetriever } = await import('../retrieval');
    const { getDefaultReranker } = await import('../reranking');
    const retriever = await getDefaultRetriever();
    const reranker = getDefaultReranker();
    defaultAgenticRAG = new AgenticRAG(retriever, reranker);
  }
  return defaultAgenticRAG;
}

export function createAgenticRAG(
  retriever: HybridRetriever,
  reranker: RerankerManager,
  config?: Partial<AgenticConfig>
): AgenticRAG {
  return new AgenticRAG(retriever, reranker, config);
}