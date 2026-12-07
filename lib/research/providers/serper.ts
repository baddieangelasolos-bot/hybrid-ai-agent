import { safeFetch } from '../../security';
import { SearchProvider, SearchOptions, SearchResult } from '../providers';

export class SerperProvider implements SearchProvider {
  name = 'serper';
  rateLimit = {
    requestsPerMinute: 100,
    requestsPerDay: 2500,
  };

  private apiKey: string;

  constructor(apiKey?: string) {
    this.apiKey = apiKey ?? process.env.SERPER_API_KEY ?? '';
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (!this.isConfigured()) {
      throw new Error('Serper API key not configured');
    }

    const maxResults = options.maxResults ?? 10;
    const recencyDays = options.recencyDays;
    const safeSearch = options.safeSearch ?? true;

    try {
      const body: Record<string, unknown> = {
        q: query,
        num: maxResults,
        safe: safeSearch ? 'active' : 'off',
      };

      if (recencyDays) {
        body.tbs = `qdr:d${recencyDays}`;
      }

      const res = await safeFetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': this.apiKey,
        },
        body: JSON.stringify(body),
        timeout: 20000,
        allowedHosts: ['google.serper.dev'],
      });

      const text = await res.text();
      if (!res.ok) {
        throw new Error(`Serper ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = JSON.parse(text) as {
        organic?: Array<{
          title: string;
          link: string;
          snippet: string;
          position?: number;
        }>;
      };

      return (data.organic ?? []).map((r, index) => ({
        title: r.title,
        url: r.link,
        snippet: r.snippet.slice(0, 500),
        source: 'serper',
        score: r.position ? 1 / r.position : undefined,
        metadata: { position: r.position },
      }));
    } catch (e) {
      if (e instanceof Error) throw e;
      throw new Error('Unknown error during Serper search');
    }
  }
}