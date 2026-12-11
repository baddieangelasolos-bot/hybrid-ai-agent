import { safeFetch } from '@/lib/security';
import { VerificationResult, Citation } from './types';

export class Verifier {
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

export async function verifyCitations(
  query: string,
  answer: string,
  citations: Citation[],
  model?: string
): Promise<VerificationResult> {
  const verifier = new Verifier(model);
  return verifier.verify(query, answer, citations);
}