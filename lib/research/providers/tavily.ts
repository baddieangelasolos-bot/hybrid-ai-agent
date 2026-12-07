import { safeFetch } from '../../security';
import { SearchProvider, SearchOptions, SearchResult } from '../providers';

export class TavilyProvider implements SearchProvider {
  name = 'tavily';
  rateLimit = {
    requestsPerMinute: 60,
    requestsPerDay: 1000,
  };

  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey ?? process.env.TAVILY_API_KEY ?? '';
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isConfigured()) {
      throw new Error('Tavily API key not configured');
    }

    const maxResults = options.maxResults ?? 10;
    const recencyDays = options.recencyDays;

    try {
      const body: Record<string, unknown> = {
        query,
        max_results: maxResults,
        include_answer: false,
        include_raw_content: false,
      };

      if (recencyDays) {
        body.search_depth = 'advanced';
        body.days = recencyDays;
      }

      const res = await safeFetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        timeout: 20000,
        allowedHosts: ['api.tavily.com'],
      });

      const text = await res.text();
      if (!res.ok) {
        throw new Error(`Tavily ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = JSON.parse(text) as {
        results?: Array<{ title: string; url: string; content: string; score?: number }>;
      };

      return (data.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.content.slice(0, 500),
        source: 'tavily',
        score: r.score,
        metadata: { rawContent: r.content },
      }));
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error('Unknown error during Tavily search');
    }
  }
}