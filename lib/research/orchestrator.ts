import { generateText } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { SearchResult, SearchProvider, SearchOptions, providerRegistry } from './providers';
import { Citation, createCitationFromSearchResult, createCitationFromPageRead } from './citations';
import { synthesizeAnswer, Conflict } from './synthesizer';

export interface PageReadResult {
  id: string;
  url: string;
  title: string;
  content: string;
  source: string;
  timestamp: number;
  citations?: string[];
}

export interface ResearchResult {
  query: string;
  subQueries: string[];
  answer: string;
  citations: Citation[];
  conflicts: Conflict[];
  metadata: {
    searchProvidersUsed: string[];
    totalResultsFound: number;
    pagesRead: number;
    claimsExtracted: number;
    durationMs: number;
  };
}

interface PlannerResult {
  subQueries: string[];
  reasoning: string;
}

class ResearchPlanner {
  private model: any;

  constructor() {
    this.model = createOpenAICompatible({
      name: 'gpt-4o-mini',
      apiKey: process.env.OPENAI_API_KEY ?? process.env.KILO_API_KEY ?? 'dummy',
      baseURL: process.env.KILO_GATEWAY_URL ?? 'https://api.openai.com/v1',
    });
  }

  async plan(query: string): Promise<string[]> {
    const prompt = `You are a research planning assistant. Given a user query, decompose it into 3-5 specific, focused sub-queries that can be searched independently to gather comprehensive information.

Original query: "${query}"

Rules:
- Each sub-query should be specific and searchable
- Cover different angles/aspects of the topic
- Avoid overlapping sub-queries
- Return 3-5 sub-queries maximum
- Output as JSON array of strings only, no extra text

Example:
Query: "What are the health benefits of intermittent fasting?"
Sub-queries: [
  "intermittent fasting weight loss scientific studies",
  "intermittent fasting insulin sensitivity metabolic health",
  "intermittent fasting autophagy cellular repair",
  "intermittent fasting risks side effects safety"
]

Now generate sub-queries for: "${query}"`;

    try {
      const { text } = await generateText({
        model: this.model,
        prompt,
        temperature: 0.3,
        maxOutputTokens: 500,
      });

      const cleaned = text.trim().replace(/^```json\s*|\s*```$/g, '');
      const result: PlannerResult = JSON.parse(cleaned);
      return result.subQueries ?? [query];
    } catch {
      return [query];
    }
  }
}

interface RankerWeights {
  relevance: number;
  credibility: number;
  recency: number;
}

const DEFAULT_WEIGHTS: RankerWeights = {
  relevance: 0.5,
  credibility: 0.3,
  recency: 0.2,
};

const DOMAIN_AUTHORITY: Record<string, number> = {
  'wikipedia.org': 0.9,
  'nih.gov': 0.95,
  'cdc.gov': 0.95,
  'who.int': 0.95,
  'pubmed.ncbi.nlm.nih.gov': 0.98,
  'arxiv.org': 0.9,
  'nature.com': 0.95,
  'science.org': 0.95,
  'ieee.org': 0.9,
  'acm.org': 0.9,
  'mit.edu': 0.9,
  'stanford.edu': 0.9,
  'harvard.edu': 0.9,
  'berkeley.edu': 0.9,
  'github.com': 0.7,
  'stackoverflow.com': 0.7,
  'medium.com': 0.5,
  'reddit.com': 0.3,
  'twitter.com': 0.2,
  'x.com': 0.2,
  'youtube.com': 0.4,
};

class ResultRanker {
  private weights: RankerWeights;

  constructor(weights: Partial<RankerWeights> = {}) {
    this.weights = { ...DEFAULT_WEIGHTS, ...weights };
  }

  private getDomainAuthority(url: string): number {
    try {
      const hostname = new URL(url).hostname.replace('www.', '');
      for (const [domain, authority] of Object.entries(DOMAIN_AUTHORITY)) {
        if (hostname.includes(domain)) return authority;
      }
      return 0.5;
    } catch {
      return 0.5;
    }
  }

  private getRecencyScore(publishedAt?: string): number {
    if (!publishedAt) return 0.5;
    try {
      const pubDate = new Date(publishedAt);
      const now = new Date();
      const daysDiff = (now.getTime() - pubDate.getTime()) / (1000 * 60 * 60 * 24);
      if (daysDiff < 7) return 1.0;
      if (daysDiff < 30) return 0.8;
      if (daysDiff < 90) return 0.6;
      if (daysDiff < 365) return 0.4;
      return 0.2;
    } catch {
      return 0.5;
    }
  }

  private getRelevanceScore(result: SearchResult, query: string): number {
    const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const text = `${result.title} ${result.snippet}`.toLowerCase();
    let matches = 0;
    for (const word of queryWords) {
      if (text.includes(word)) matches++;
    }
    return queryWords.length > 0 ? matches / queryWords.length : 0;
  }

  rank(results: SearchResult[], query: string): SearchResult[] {
    return results
      .map((result) => {
        const relevance = this.getRelevanceScore(result, query);
        const credibility = this.getDomainAuthority(result.url);
        const recency = this.getRecencyScore(result.metadata?.publishedAt as string);

        const score =
          relevance * this.weights.relevance +
          credibility * this.weights.credibility +
          recency * this.weights.recency;

        return { ...result, score };
      })
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }
}

class ContentExtractor {
  private model: any;

  constructor() {
    const client = createOpenAICompatible({
      name: 'kilo-research',
      apiKey: process.env.OPENAI_API_KEY ?? process.env.KILO_API_KEY ?? 'dummy',
      baseURL: process.env.KILO_GATEWAY_URL ?? 'https://api.openai.com/v1',
    });
    this.model = client.chatModel('gpt-4o-mini');
  }

  async extractClaims(page: PageReadResult): Promise<string[]> {
    const prompt = `Extract verifiable, factual claims from the following page content. Focus on specific statements that can be verified or contradicted by other sources.

Page title: ${page.title}
Page URL: ${page.url}
Content: ${page.content.slice(0, 8000)}

Rules:
- Extract 5-15 specific, verifiable claims
- Each claim should be a complete sentence
- Focus on facts, statistics, findings, assertions
- Avoid opinions, speculation, or vague statements
- Return as JSON array of strings only, no extra text

Example output:
[
  "The global average temperature has risen 1.1°C since pre-industrial times.",
  "CO2 concentrations reached 420 ppm in 2023.",
  "The IPCC AR6 report was published in 2021."
]`;

    try {
      const { text } = await generateText({
        model: this.model,
        prompt,
        temperature: 0.2,
        maxOutputTokens: 1500,
      });

      const cleaned = text.trim().replace(/^```json\s*|\s*```$/g, '');
      const claims = JSON.parse(cleaned);
      return Array.isArray(claims) ? claims.filter(c => typeof c === 'string' && c.length > 20) : [];
    } catch {
      return [];
    }
  }
}

async function readPage(url: string): Promise<PageReadResult | null> {
  try {
    const { safeFetch } = await import('../security');
    const res = await safeFetch(`https://r.jina.ai/${encodeURIComponent(url)}`, {
      headers: { Accept: 'text/plain' },
      timeout: 30000,
      allowedHosts: ['r.jina.ai'],
    });
    const text = await res.text();
    if (!res.ok) return null;

    const titleMatch = /^Title:\s*(.+)$/m.exec(text);
    return {
      id: crypto.randomUUID(),
      url,
      title: titleMatch ? titleMatch[1].trim() : new URL(url).hostname,
      content: text.slice(0, 12000),
      source: 'jina-reader',
      timestamp: Date.now(),
      citations: [url],
    };
  } catch {
    return null;
  }
}

async function verifyClaims(claims: string[], citations: Citation[]): Promise<Map<string, { supports: number; contradicts: number; neutral: number }>> {
  const verification = new Map<string, { supports: number; contradicts: number; neutral: number }>();

  for (const claim of claims) {
    let supports = 0;
    let contradicts = 0;
    let neutral = 0;

    for (const citation of citations) {
      const claimLower = claim.toLowerCase();
      const snippetLower = citation.snippet.toLowerCase();

      const claimWords = new Set(claimLower.split(/\s+/).filter(w => w.length > 3));
      const snippetWords = new Set(snippetLower.split(/\s+/).filter(w => w.length > 3));
      const overlap = [...claimWords].filter(w => snippetWords.has(w)).length;
      const ratio = claimWords.size > 0 ? overlap / claimWords.size : 0;

      const negationWords = ['not', 'no', 'never', 'none', 'neither', 'nor', 'without', 'lack', 'absent', 'false', 'incorrect', 'wrong'];
      const claimHasNegation = negationWords.some(n => claimLower.includes(` ${n} `));
      const snippetHasNegation = negationWords.some(n => snippetLower.includes(` ${n} `));

      if (ratio > 0.4 && claimHasNegation === snippetHasNegation) {
        supports++;
      } else if (ratio > 0.4 && claimHasNegation !== snippetHasNegation) {
        contradicts++;
      } else if (ratio > 0.15) {
        neutral++;
      }
    }

    verification.set(claim, { supports, contradicts, neutral });
  }

  return verification;
}

class ResearchOrchestrator {
  private planner: ResearchPlanner;
  private ranker: ResultRanker;
  private extractor: ContentExtractor;
  private providers: SearchProvider[];

  constructor() {
    this.planner = new ResearchPlanner();
    this.ranker = new ResultRanker();
    this.extractor = new ContentExtractor();
    this.providers = providerRegistry.getAvailable();
  }

  async execute(query: string): Promise<ResearchResult> {
    const startTime = Date.now();

    const subQueries = await this.planner.plan(query);

    const searchOptions: SearchOptions = { maxResults: 8, recencyDays: 365 };

    const searchPromises = subQueries.flatMap((sq) =>
      this.providers.map(async (provider) => {
        try {
          const results = await provider.search(sq, searchOptions);
          return results.map(r => ({ ...r, subQuery: sq, provider: provider.name }));
        } catch {
          return [];
        }
      })
    );

    const allResults = (await Promise.all(searchPromises)).flat();

    const rankedResults = this.ranker.rank(allResults, query);

    const topResults = rankedResults.slice(0, 20);

    const pageReadPromises = topResults.map(async (result) => {
      const page = await readPage(result.url);
      if (page) {
        const citation = createCitationFromPageRead(
          { title: page.title, url: page.url, content: page.content, source: page.source },
          { confidence: 0.9 }
        );
        return { page, citation };
      }
      return null;
    });

    const pageResults = (await Promise.all(pageReadPromises)).filter(Boolean) as Array<{ page: PageReadResult; citation: Citation }>;

    const allClaims: string[] = [];
    const claimSources = new Map<string, Citation[]>();

    for (const { page, citation } of pageResults) {
      const claims = await this.extractor.extractClaims(page);
      for (const claim of claims) {
        allClaims.push(claim);
        const existing = claimSources.get(claim) ?? [];
        existing.push(citation);
        claimSources.set(claim, existing);
      }
    }

    const uniqueClaims = [...new Set(allClaims)];

    const allCitations = pageResults.map(p => p.citation);

    const verification = await verifyClaims(uniqueClaims, allCitations);

    const { answer, citations, conflicts } = await synthesizeAnswer(query, topResults, allCitations);

    return {
      query,
      subQueries,
      answer,
      citations,
      conflicts,
      metadata: {
        searchProvidersUsed: [...new Set(allResults.map(r => r.provider))],
        totalResultsFound: allResults.length,
        pagesRead: pageResults.length,
        claimsExtracted: uniqueClaims.length,
        durationMs: Date.now() - startTime,
      },
    };
  }
}

export { ResearchPlanner, ResultRanker, ContentExtractor, ResearchOrchestrator };
export type { PlannerResult, RankerWeights };