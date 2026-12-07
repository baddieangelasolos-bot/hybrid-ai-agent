import { safeFetch } from '../../security';
import { SearchProvider, SearchOptions, SearchResult } from '../providers';

export class BraveProvider implements SearchProvider {
  name = 'brave';
  rateLimit = {
    requestsPerMinute: 20,
    requestsPerDay: 2000,
  };

  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey ?? process.env.BRAVE_API_KEY ?? '';
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isConfigured()) {
      throw new Error('Brave API key not configured');
    }

    const maxResults = options.maxResults ?? 10;
    const recencyDays = options.recencyDays;
    const safeSearch = options.safeSearch ?? true;

    try {
      const params = new URLSearchParams({
        q: query,
        count: String(maxResults),
        safesearch: safeSearch ? 'strict' : 'off',
      });

      if (recencyDays) {
        params.set('freshness', recencyDays === 1 ? 'pd' : recencyDays <= 7 ? 'pw' : recencyDays <= 30 ? 'pm' : 'py');
      }

      const res = await safeFetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': this.apiKey,
        },
        timeout: 20000,
        allowedHosts: ['api.search.brave.com'],
      });

      const text = await res.text();
      if (!res.ok) {
        throw new Error(`Brave ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = JSON.parse(text) as {
        web?: {
          results?: Array<{
            title: string;
            url: string;
            description: string;
            age?: string;
            language?: string;
          }>;
        };
      };

      return (data.web?.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.description.slice(0, 500),
        source: 'brave',
        metadata: { age: r.age, language: r.language },
      }));
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error('Unknown error during Brave search');
    }
  }
}