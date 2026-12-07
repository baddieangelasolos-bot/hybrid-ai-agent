import * as cheerio from 'cheerio';
import { Readability } from '@mozilla/readability';
import { safeFetch } from '@/lib/security';

export interface PageMetadata {
  title?: string;
  author?: string;
  publishedAt?: string;
  description?: string;
  image?: string;
  siteName?: string;
  schemaOrg?: Record<string, unknown>;
  openGraph?: Record<string, unknown>;
  twitterCard?: Record<string, unknown>;
}

export interface PageReadResult {
  url: string;
  title: string;
  content: string;
  source: string;
  metadata: PageMetadata;
}

export interface PageReader {
  name: string;
  read(url: string): Promise<PageReadResult>;
  isAvailable(): boolean;
}

function extractMetadata($: cheerio.CheerioAPI, url: string): PageMetadata {
  const metadata: PageMetadata = {};
  const hostname = new URL(url).hostname;

  const ogTitle = $('meta[property="og:title"]').attr('content');
  const ogDescription = $('meta[property="og:description"]').attr('content');
  const ogImage = $('meta[property="og:image"]').attr('content');
  const ogSiteName = $('meta[property="og:site_name"]').attr('content');
  const ogType = $('meta[property="og:type"]').attr('content');
  const ogUrl = $('meta[property="og:url"]').attr('content');

  if (ogTitle) metadata.title = ogTitle;
  if (ogDescription) metadata.description = ogDescription;
  if (ogImage) metadata.image = ogImage;
  if (ogSiteName) metadata.siteName = ogSiteName;

  metadata.openGraph = {};
  $('meta[property^="og:"]').each((_, el) => {
    const property = $(el).attr('property');
    const content = $(el).attr('content');
    if (property && content) {
      (metadata.openGraph as Record<string, string>)[property] = content;
    }
  });

  const twitterCard = $('meta[name="twitter:card"]').attr('content');
  const twitterTitle = $('meta[name="twitter:title"]').attr('content');
  const twitterDescription = $('meta[name="twitter:description"]').attr('content');
  const twitterImage = $('meta[name="twitter:image"]').attr('content');
  const twitterSite = $('meta[name="twitter:site"]').attr('content');
  const twitterCreator = $('meta[name="twitter:creator"]').attr('content');

  metadata.twitterCard = {};
  $('meta[name^="twitter:"]').each((_, el) => {
    const name = $(el).attr('name');
    const content = $(el).attr('content');
    if (name && content) {
      (metadata.twitterCard as Record<string, string>)[name] = content;
    }
  });

  if (twitterTitle && !metadata.title) metadata.title = twitterTitle;
  if (twitterDescription && !metadata.description) metadata.description = twitterDescription;
  if (twitterImage && !metadata.image) metadata.image = twitterImage;

  const schemaOrgScripts = $('script[type="application/ld+json"]');
  const schemaOrgData: Record<string, unknown>[] = [];
  schemaOrgScripts.each((_, el) => {
    try {
      const content = $(el).html();
      if (content) {
        const parsed = JSON.parse(content);
        schemaOrgData.push(parsed);
      }
    } catch {
    }
  });

  if (schemaOrgData.length > 0) {
    metadata.schemaOrg = schemaOrgData[0];
    const firstSchema = schemaOrgData[0] as Record<string, unknown>;
    if (!metadata.author) {
      const author = firstSchema.author;
      if (author && typeof author === 'object' && 'name' in author) {
        metadata.author = (author as { name: string }).name;
      } else if (typeof author === 'string') {
        metadata.author = author;
      }
    }
    if (!metadata.publishedAt) {
      const datePublished = firstSchema.datePublished;
      if (datePublished && typeof datePublished === 'string') {
        metadata.publishedAt = datePublished;
      }
    }
    if (!metadata.title) {
      const headline = firstSchema.headline;
      if (headline && typeof headline === 'string') {
        metadata.title = headline;
      }
    }
    if (!metadata.description) {
      const description = firstSchema.description;
      if (description && typeof description === 'string') {
        metadata.description = description;
      }
    }
  }

  const metaAuthor = $('meta[name="author"]').attr('content');
  if (metaAuthor && !metadata.author) metadata.author = metaAuthor;

  const metaPublishedAt = $('meta[property="article:published_time"]').attr('content') ||
    $('meta[name="published"]').attr('content') ||
    $('meta[name="pubdate"]').attr('content') ||
    $('meta[itemprop="datePublished"]').attr('content');
  if (metaPublishedAt && !metadata.publishedAt) metadata.publishedAt = metaPublishedAt;

  if (!metadata.title) {
    const titleTag = $('title').text().trim();
    if (titleTag) metadata.title = titleTag;
  }
  if (!metadata.description) {
    const metaDesc = $('meta[name="description"]').attr('content');
    if (metaDesc) metadata.description = metaDesc;
  }
  if (!metadata.siteName) {
    metadata.siteName = hostname;
  }

  return metadata;
}

export class JinaReader implements PageReader {
  name = 'jina-reader';

  isAvailable(): boolean {
    return true;
  }

  async read(url: string): Promise<PageReadResult> {
    const response = await safeFetch(`https://r.jina.ai/${url}`, {
      headers: { Accept: 'text/plain' },
      timeout: 25000,
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Jina Reader returned ${response.status}: ${text.slice(0, 200)}`);
    }

    const titleMatch = /^Title:\s*(.+)$/m.exec(text);
    const $ = cheerio.load(text);
    const metadata = extractMetadata($, url);

    return {
      url,
      title: titleMatch ? titleMatch[1].trim() : (metadata.title || new URL(url).hostname),
      content: text,
      source: this.name,
      metadata,
    };
  }
}

export class TextiseReader implements PageReader {
  name = 'textise-reader';

  isAvailable(): boolean {
    return true;
  }

  async read(url: string): Promise<PageReadResult> {
    const textiseUrl = `https://r.jina.ai/http://textise.net/showtext.aspx?strURL=${encodeURIComponent(url)}`;
    const response = await safeFetch(textiseUrl, {
      headers: { Accept: 'text/plain' },
      timeout: 30000,
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Textise Reader returned ${response.status}: ${text.slice(0, 200)}`);
    }

    const titleMatch = /^Title:\s*(.+)$/m.exec(text);
    const $ = cheerio.load(text);
    const metadata = extractMetadata($, url);

    return {
      url,
      title: titleMatch ? titleMatch[1].trim() : (metadata.title || new URL(url).hostname),
      content: text,
      source: this.name,
      metadata,
    };
  }
}

export class ReadabilityReader implements PageReader {
  name = 'readability-reader';

  isAvailable(): boolean {
    return true;
  }

  async read(url: string): Promise<PageReadResult> {
    const response = await safeFetch(url, {
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HybridAI/1.0; +https://hybrid-ai.example.com)',
      },
    });

    const html = await response.text();
    if (!response.ok) {
      throw new Error(`Readability Reader fetch failed with ${response.status}`);
    }

    const $ = cheerio.load(html);
    const document = new DOMParser().parseFromString(html, 'text/html');
    const reader = new Readability(document);
    const article = reader.parse();

    const metadata = extractMetadata($, url);

    if (!article || !article.textContent) {
      throw new Error('Readability could not extract content');
    }

    return {
      url,
      title: article.title || metadata.title || new URL(url).hostname,
      content: article.textContent,
      source: this.name,
      metadata,
    };
  }
}

export class TrafilaturaReader implements PageReader {
  name = 'trafilatura-reader';
  private endpoint: string;

  constructor(endpoint?: string) {
    this.endpoint = endpoint || process.env.TRAFILATURA_ENDPOINT || '';
  }

  isAvailable(): boolean {
    return Boolean(this.endpoint);
  }

  async read(url: string): Promise<PageReadResult> {
    if (!this.endpoint) {
      throw new Error('Trafilatura endpoint not configured');
    }

    const response = await safeFetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      timeout: 60000,
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(`Trafilatura returned ${response.status}: ${JSON.stringify(data).slice(0, 200)}`);
    }

    const title = data.title || new URL(url).hostname;
    const content = data.text || data.content || '';
    const metadata: PageMetadata = {
      title,
      author: data.author,
      publishedAt: data.date,
      description: data.description,
      siteName: data.sitename || data.hostname,
    };

    return {
      url,
      title,
      content,
      source: this.name,
      metadata,
    };
  }
}

export class PageReaderRegistry {
  private readers = new Map<string, PageReader>();
  private availability = new Map<string, boolean>();

  register(reader: PageReader): void {
    this.readers.set(reader.name, reader);
    this.availability.set(reader.name, reader.isAvailable());
  }

  get(name: string): PageReader | undefined {
    return this.readers.get(name);
  }

  getAll(): PageReader[] {
    return Array.from(this.readers.values());
  }

  getAvailable(): PageReader[] {
    return this.getAll().filter((r) => this.availability.get(r.name) === true);
  }

  getEnabledInOrder(): PageReader[] {
    const preferredOrder = ['jina-reader', 'textise-reader', 'readability-reader', 'trafilatura-reader'];
    const available = this.getAvailable();
    return preferredOrder
      .map((name) => available.find((r) => r.name === name))
      .filter((r): r is PageReader => r !== undefined);
  }

  setAvailability(name: string, available: boolean): void {
    this.availability.set(name, available);
  }

  isAvailable(name: string): boolean {
    return this.availability.get(name) === true;
  }

  has(name: string): boolean {
    return this.readers.has(name);
  }

  remove(name: string): boolean {
    this.availability.delete(name);
    return this.readers.delete(name);
  }

  clear(): void {
    this.readers.clear();
    this.availability.clear();
  }
}

export const pageReaderRegistry = new PageReaderRegistry();

pageReaderRegistry.register(new JinaReader());
pageReaderRegistry.register(new TextiseReader());
pageReaderRegistry.register(new ReadabilityReader());
pageReaderRegistry.register(new TrafilaturaReader());

export function extractMetadataFromHtml(html: string, url: string): PageMetadata {
  const $ = cheerio.load(html);
  return extractMetadata($, url);
}