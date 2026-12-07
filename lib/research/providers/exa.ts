import { safeFetch } from '../../security';
import { SearchProvider, SearchOptions, SearchResult } from '../providers';

export class ExaProvider implements SearchProvider {
  name = 'exa';
  rateLimit = {
    requestsPerMinute: 60,
    requestsPerDay: 1000,
  };

  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey ?? process.env.EXA_API_KEY ?? '';
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isConfigured()) {
      throw new Error('Exa API key not configured');
    }

    const maxResults = options.maxResults ?? 10;
    const recencyDays = options.recencyDays;

    try {
      const body: Record<string, unknown> = {
        query,
        numResults: maxResults,
        type: 'neural',
        useAutoprompt: true,
      };

      if (recencyDays) {
        body.startPublishedDate = new Date(Date.now() - recencyDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      }

      const res = await safeFetch('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify(body),
        timeout: 30000,
        allowedHosts: ['api.exa.ai'],
      });

      const text = await res.text();
      if (!res.ok) {
        throw new Error(`Exa ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = JSON.parse(text) as {
        results?: Array<{
          title: string;
          url: string;
          text: string;
          score?: number;
          publishedDate?: string;
          author?: string;
        }>;
      };

      return (data.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.text.slice(0, 500),
        source: 'exa',
        score: r.score,
        metadata: { publishedDate: r.publishedDate, author: r.author },
      }));
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error('Unknown error during Exa search');
    }
  }
}