import { generateEmbedding } from '../embeddings';
import { HybridRetriever, RetrievalContext, RetrievalResult } from '../retrieval';
import { RerankerManager, RerankResult } from '../reranking';
import { QueryPlan, RetrievalStep, AgenticConfig } from './types';

export async function retrieveForQuery(
  plan: QueryPlan,
  retriever: HybridRetriever,
  reranker: RerankerManager,
  config: AgenticConfig,
  collections?: string[]
): Promise<RetrievalStep[]> {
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

      const results = await retriever.search(context);
      const reranked = await reranker.rerank(subQuery.query, results);

      return {
        subQueryId: subQuery.id,
        query: subQuery.query,
        results,
        rerankedResults: reranked.slice(0, config.rerankTopK),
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

      const results = await retriever.search(context);
      const reranked = await reranker.rerank(subQuery.query, results);

      steps.push({
        subQueryId: subQuery.id,
        query: subQuery.query,
        results,
        rerankedResults: reranked.slice(0, config.rerankTopK),
        timestamp: Date.now(),
      });
    }
  }

  return steps;
}