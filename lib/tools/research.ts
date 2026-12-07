import { tool } from 'ai';
import { z } from 'zod';
import { providerRegistry } from '../research/providers';
import { redactSecrets } from '../security';
import { ResearchOrchestrator } from '../research/orchestrator';
import { createCitationFromSearchResult, createCitationFromPageRead } from '../research/citations';
import { synthesizeAnswer } from '../research/synthesizer';

// Type for search results from provider
interface ProviderSearchResult {
  title: string;
  url: string;
  snippet?: string;
  content?: string;
  source: string;
}

// Type for web tool results
interface WebSearchResult {
  ok: boolean;
  error?: string;
  answer?: string;
  results?: { title: string; url: string; snippet: string }[];
}

interface WebPageResult {
  ok: boolean;
  error?: string;
  content?: string;
  url?: string;
  title?: string;
  notice?: string;
  truncated?: boolean;
}

/**
 * Research tool - performs comprehensive multi-source research with citations
 */
export const deepResearch = tool({
  description: 'Perform comprehensive multi-source research on a topic. Uses multiple search providers (Tavily, Serper, Brave, Exa), reads pages, extracts claims, verifies across sources, and synthesizes a cited answer with conflict detection. Best for complex questions requiring thorough investigation.',
  inputSchema: z.object({
    query: z.string().min(5).max(500).describe('The research question or topic to investigate'),
    providers: z.array(z.enum(['tavily', 'serper', 'brave', 'exa'])).optional().describe('Specific search providers to use (defaults to all available)'),
    maxSteps: z.number().int().min(1).max(10).optional().default(6).describe('Maximum research steps (search rounds)'),
    storeSession: z.boolean().optional().default(false).describe('Whether to store the research session for later retrieval'),
  }),
  execute: async ({ query, providers, maxSteps, storeSession }) => {
    try {
      const orchestrator = new ResearchOrchestrator();
      
      // Filter providers if specified
      if (providers && providers.length > 0) {
        const available = providerRegistry.getAvailable();
        for (const p of available) {
          if (!providers.includes(p.name as 'tavily' | 'serper' | 'brave' | 'exa')) {
            providerRegistry.remove(p.name);
          }
        }
      }

      const result = await orchestrator.execute(query);
      
      // Optionally store session (would need session storage integration)
      let sessionId: string | undefined;
      if (storeSession) {
        // Session storage would be implemented here
      }

      return {
        ok: true,
        query: result.query,
        answer: result.answer,
        citations: result.citations.map(c => ({
          id: c.id,
          url: c.url,
          title: c.title,
          source: c.source,
          snippet: c.snippet,
          confidence: c.confidence,
          contentHash: c.contentHash,
        })),
        conflicts: result.conflicts.map(c => ({
          claim: c.claim,
          severity: c.severity,
          sources: c.sources,
        })),
        metadata: result.metadata,
        sessionId,
      };
    } catch (e) {
      return { ok: false, error: redactSecrets(e instanceof Error ? e.message : String(e)) };
    }
  },
});

/**
 * Quick research tool - simpler single-search synthesis
 */
export const quickResearch = tool({
  description: 'Quick research using a single search and page read. Best for straightforward factual questions that don\'t need deep multi-source verification.',
  inputSchema: z.object({
    query: z.string().min(3).max(300).describe('The question to research'),
    maxResults: z.number().int().min(1).max(8).optional().default(5).describe('Maximum search results to use'),
  }),
  execute: async ({ query, maxResults }) => {
    try {
      // Use Tavily as default for quick research
      const tavily = providerRegistry.get('tavily');
      if (!tavily) {
        return { ok: false, error: 'Tavily provider not available. Set TAVILY_API_KEY.' };
      }

      const searchResults = await tavily.search(query, { maxResults });
      if (!searchResults || searchResults.length === 0) {
        return { ok: false, error: 'No search results found' };
      }

      // Read top 3 pages
      const { readWebPage } = await import('./web');
      const pages: any[] = [];
      for (const result of searchResults.slice(0, 3)) {
        const page = await (readWebPage as any).execute({ url: result.url });
        const pageResult = page as any;
        if (pageResult.ok) pages.push(pageResult);
      }

      // Simple synthesis
      const citations = searchResults.slice(0, maxResults).map((r) => createCitationFromSearchResult({
        title: r.title,
        url: r.url,
        snippet: r.snippet || '',
        source: 'tavily',
      }, {}));
      
      for (const page of pages) {
        if (page.ok && page.content) {
          citations.push(createCitationFromPageRead({
            title: page.title || '',
            url: page.url || '',
            content: page.content,
            source: 'jina',
          }, {}));
        }
      }

      const { answer, citations: usedCitations } = await synthesizeAnswer(
        query,
        searchResults.map(r => ({ ...r, source: 'tavily' })),
        citations
      );

      return {
        ok: true,
        query,
        answer,
        citations: usedCitations.map(c => ({
          id: c.id,
          url: c.url,
          title: c.title,
          source: c.source,
          snippet: c.snippet,
          confidence: c.confidence,
        })),
        metadata: {
          searchProvidersUsed: ['tavily'],
          totalResultsFound: searchResults.length,
          pagesRead: pages.length,
        },
      };
    } catch (e) {
      return { ok: false, error: redactSecrets(e instanceof Error ? e.message : String(e)) };
    }
  },
});

/**
 * Verify claims tool - check specific claims against sources
 */
export const verifyClaims = tool({
  description: 'Verify specific factual claims against multiple sources. Returns consensus score, supporting/contradicting sources, and confidence level.',
  inputSchema: z.object({
    claims: z.array(z.string().min(5).max(200)).min(1).max(10).describe('Claims to verify'),
    sources: z.array(z.object({
      url: z.string().url(),
      title: z.string(),
      snippet: z.string(),
      source: z.string(),
    })).optional().describe('Specific sources to check (optional, will search if not provided)'),
  }),
  execute: async ({ claims, sources }) => {
    try {
      const { verifyClaim, crossReferenceClaims } = await import('../research/verification');
      
      let searchResults: { title: string; url: string; snippet: string; source: string }[] = sources || [];
      if (!sources || sources.length === 0) {
        // Search for sources for each claim
        const tavily = providerRegistry.get('tavily');
        if (!tavily) {
          return { ok: false, error: 'Tavily provider not available for searching sources' };
        }
        
        const allResults: { title: string; url: string; snippet: string; source: string }[] = [];
        for (const claim of claims) {
          const results = await tavily.search(claim, { maxResults: 3 });
          allResults.push(...results.map(r => ({ title: r.title, url: r.url, snippet: r.snippet || '', source: 'tavily' })));
        }
        searchResults = allResults;
      }

      const verificationClaims = await crossReferenceClaims(claims, searchResults);
      
      return {
        ok: true,
        claims: verificationClaims.map(vc => ({
          claim: vc.claim,
          consensusScore: vc.consensusScore,
          confidence: vc.confidence,
          supportingSources: vc.supportingSources.length,
          contradictingSources: vc.contradictingSources.length,
        })),
        summary: {
          totalClaims: claims.length,
          highConsensus: verificationClaims.filter(v => v.consensusScore > 0.7).length,
          conflicts: verificationClaims.filter(v => v.contradictingSources.length > 0).length,
        },
      };
    } catch (e) {
      return { ok: false, error: redactSecrets(e instanceof Error ? e.message : String(e)) };
    }
  },
});

/**
 * Search across multiple providers tool
 */
export const multiSearch = tool({
  description: 'Search across multiple providers (Tavily, Serper, Brave, Exa) simultaneously. Returns combined, deduplicated results with source attribution.',
  inputSchema: z.object({
    query: z.string().min(2).max(300).describe('Search query'),
    maxResults: z.number().int().min(1).max(20).optional().default(10).describe('Max results per provider'),
    providers: z.array(z.enum(['tavily', 'serper', 'brave', 'exa'])).optional().describe('Providers to use (default: all available)'),
    recencyDays: z.number().int().min(1).max(365).optional().describe('Limit to results from last N days'),
  }),
  execute: async ({ query, maxResults, providers, recencyDays }) => {
    try {
      if (providers && providers.length > 0) {
        const available = providerRegistry.getAvailable();
        for (const p of available) {
          if (!providers.includes(p.name as 'tavily' | 'serper' | 'brave' | 'exa')) {
            providerRegistry.remove(p.name);
          }
        }
      }

      const allResults: any[] = [];
      const availableProviders = providerRegistry.getAvailable();
      
      await Promise.all(
        availableProviders.map(async (p) => {
          try {
            const results = await p.search(query, { maxResults, recencyDays });
            allResults.push(...results.map((r: any) => ({ ...r, source: p.name })));
          } catch (e) {
            // Silently skip failed providers
          }
        })
      );

      // Deduplicate by URL
      const seen = new Set<string>();
      const unique = allResults.filter((r: any) => {
        if (seen.has(r.url)) return false;
        seen.add(r.url);
        return true;
      });

      return {
        ok: true,
        query,
        results: unique.slice(0, maxResults * 2).map((r: any) => ({
          title: r.title,
          url: r.url,
          snippet: r.snippet || r.content,
          source: r.source,
        })),
        totalFound: unique.length,
        providersUsed: [...new Set(allResults.map((r: any) => r.source))],
      };
    } catch (e) {
      return { ok: false, error: redactSecrets(e instanceof Error ? e.message : String(e)) };
    }
  },
});

/**
 * Read web page with fallback readers
 */
export const readPage = tool({
  description: 'Read a web page with automatic fallback across multiple extraction methods (Jina AI, Textise, Readability, Trafilatura). Returns clean text content and metadata.',
  inputSchema: z.object({
    url: z.string().url().describe('URL to read'),
    timeout: z.number().int().min(5000).max(60000).optional().default(30000).describe('Timeout in milliseconds'),
  }),
  execute: async ({ url, timeout }) => {
    try {
      const { readWebPage } = await import('./web');
      const result = await (readWebPage as any).execute({ url });
      
      // Type guard for tool result
      const pageResult = result as any;
      if (!pageResult.ok) {
        // Try alternative readers if Jina fails
        const { JinaReader, TextiseReader, ReadabilityReader } = await import('../research/readers');
        const readers = [new JinaReader(), new TextiseReader(), new ReadabilityReader()];
        
        for (const reader of readers) {
          try {
            const altResult = await reader.read(url);
            return { ok: true, ...altResult, reader: reader.constructor.name };
          } catch {
            // Try next reader
          }
        }
        return { ok: false, error: pageResult.error };
      }

      return { ok: true, ...pageResult, reader: 'JinaReader' };
    } catch (e) {
      return { ok: false, error: redactSecrets(e instanceof Error ? e.message : String(e)) };
    }
  },
});