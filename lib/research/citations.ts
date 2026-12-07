import { createHash } from 'crypto';

export interface CitationMetadata {
  author?: string;
  publishedAt?: string;
  domainAuthority?: number;
  [key: string]: unknown;
}

export interface Citation {
  id: string;
  url: string;
  title: string;
  source: string;
  snippet: string;
  confidence: number;
  accessedAt: number;
  contentHash: string;
  metadata: CitationMetadata;
}

export function generateContentHash(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function deduplicateCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const unique: Citation[] = [];

  for (const citation of citations) {
    if (!seen.has(citation.contentHash)) {
      seen.add(citation.contentHash);
      unique.push(citation);
    }
  }

  return unique;
}

function formatAuthor(name?: string): string {
  if (!name) return '';
  const parts = name.split(' ');
  const lastName = parts.pop();
  const initials = parts.map(p => p[0].toUpperCase() + '.').join(' ');
  return `${lastName}, ${initials}`;
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return 'n.d.';
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return 'n.d.';
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return url;
  }
}

export function formatCitations(citations: Citation[], style: 'apa' | 'mla' | 'ieee' | 'inline'): string {
  if (citations.length === 0) return '';

  switch (style) {
    case 'apa':
      return citations.map((c, i) => {
        const author = formatAuthor(c.metadata.author as string);
        const date = formatDate(c.metadata.publishedAt as string);
        const title = c.title;
        const domain = extractDomain(c.url);
        const accessed = new Date(c.accessedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        return `${i + 1}. ${author} (${date}). ${title}. ${domain}. Retrieved ${accessed}, from ${c.url}`;
      }).join('\n\n');

    case 'mla':
      return citations.map((c, i) => {
        const author = c.metadata.author ? `${c.metadata.author}. ` : '';
        const title = `"${c.title}."`;
        const domain = extractDomain(c.url);
        const date = formatDate(c.metadata.publishedAt as string);
        const accessed = new Date(c.accessedAt).toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
        return `${i + 1}. ${author}${title} ${domain}, ${date}, ${c.url}. Accessed ${accessed}.`;
      }).join('\n\n');

    case 'ieee':
      return citations.map((c, i) => {
        const author = c.metadata.author ? `${c.metadata.author}, ` : '';
        const title = `"${c.title},"`;
        const domain = extractDomain(c.url);
        const date = formatDate(c.metadata.publishedAt as string);
        const accessed = new Date(c.accessedAt).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
        return `[${i + 1}] ${author}${title} ${domain}, ${date}. [Online]. Available: ${c.url} [Accessed: ${accessed}].`;
      }).join('\n\n');

    case 'inline':
      return citations.map((c, i) => `[${i + 1}] ${c.title} (${c.url})`).join('; ');

    default:
      return citations.map((c, i) => `[${i + 1}] ${c.title} (${c.url})`).join('; ');
  }
}

export function inlineCitationMarkers(text: string, citations: Citation[]): string {
  let result = text;
  const citationMap = new Map<string, number>();

  citations.forEach((c, i) => {
    citationMap.set(c.url, i + 1);
    if (c.id !== c.url) {
      citationMap.set(c.id, i + 1);
    }
  });

  result = result.replace(/\[source:([^\]]+)\]/g, (match, url) => {
    const num = citationMap.get(url.trim());
    return num ? `[${num}]` : match;
  });

  result = result.replace(/\[([^\]]+)\]/g, (match, content) => {
    if (/^\d+$/.test(content.trim())) return match;
    const num = citationMap.get(content.trim());
    return num ? `[${num}]` : match;
  });

  return result;
}

export function createCitationFromSearchResult(
  result: { title: string; url: string; snippet: string; source: string },
  options: { confidence?: number; metadata?: CitationMetadata } = {}
): Citation {
  const content = `${result.title}\n${result.url}\n${result.snippet}`;
  return {
    id: crypto.randomUUID(),
    url: result.url,
    title: result.title,
    source: result.source,
    snippet: result.snippet,
    confidence: options.confidence ?? 0.8,
    accessedAt: Date.now(),
    contentHash: generateContentHash(content),
    metadata: options.metadata ?? {},
  };
}

export function createCitationFromPageRead(
  result: { title: string; url: string; content: string; source: string },
  options: { confidence?: number; metadata?: CitationMetadata } = {}
): Citation {
  const snippet = result.content.slice(0, 500);
  const content = `${result.title}\n${result.url}\n${snippet}`;
  return {
    id: crypto.randomUUID(),
    url: result.url,
    title: result.title,
    source: result.source,
    snippet,
    confidence: options.confidence ?? 0.9,
    accessedAt: Date.now(),
    contentHash: generateContentHash(content),
    metadata: options.metadata ?? {},
  };
}