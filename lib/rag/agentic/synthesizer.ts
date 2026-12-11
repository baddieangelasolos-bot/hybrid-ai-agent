import { safeFetch } from '@/lib/security';
import { RerankResult } from '../reranking';
import { QueryPlan, SynthesisResult, Citation } from './types';

export class Synthesizer {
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

    const steps: SynthesisResult['steps'] = [];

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

export async function synthesizeAnswer(
  query: string,
  rerankedResults: RerankResult[],
  plan: QueryPlan,
  previousAnswer?: string,
  model?: string
): Promise<SynthesisResult> {
  const synthesizer = new Synthesizer(model);
  return synthesizer.synthesize(query, rerankedResults, plan, previousAnswer);
}