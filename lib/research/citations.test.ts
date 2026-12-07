import { describe, it, expect } from 'vitest';
import {
  Citation,
  generateContentHash,
  deduplicateCitations,
  formatCitations,
  inlineCitationMarkers,
  createCitationFromSearchResult,
  createCitationFromPageRead,
} from './citations';

describe('citations', () => {
  const sampleCitation: Citation = {
    id: 'test-1',
    url: 'https://example.com/article',
    title: 'Test Article',
    source: 'test',
    snippet: 'This is a test snippet',
    confidence: 0.9,
    accessedAt: Date.now(),
    contentHash: 'abc123',
    metadata: { author: 'John Doe', publishedAt: '2024-01-15', domainAuthority: 85 },
  };

  const sampleCitation2: Citation = {
    id: 'test-2',
    url: 'https://example.com/article2',
    title: 'Another Article',
    source: 'test',
    snippet: 'Another test snippet',
    confidence: 0.8,
    accessedAt: Date.now(),
    contentHash: 'def456',
    metadata: { author: 'Jane Smith', publishedAt: '2024-02-20', domainAuthority: 90 },
  };

  describe('generateContentHash', () => {
    it('should generate consistent SHA-256 hashes', () => {
      const hash1 = generateContentHash('test content');
      const hash2 = generateContentHash('test content');
      expect(hash1).toBe(hash2);
      expect(hash1.length).toBe(64);
    });

    it('should generate different hashes for different content', () => {
      const hash1 = generateContentHash('content 1');
      const hash2 = generateContentHash('content 2');
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('deduplicateCitations', () => {
    it('should remove duplicates by contentHash', () => {
      const duplicate = { ...sampleCitation, id: 'different-id' };
      const result = deduplicateCitations([sampleCitation, duplicate, sampleCitation2]);
      expect(result.length).toBe(2);
      expect(result.map(c => c.contentHash)).toEqual(['abc123', 'def456']);
    });

    it('should keep first occurrence', () => {
      const first = { ...sampleCitation, contentHash: 'same' };
      const second = { ...sampleCitation2, contentHash: 'same' };
      const result = deduplicateCitations([first, second]);
      expect(result.length).toBe(1);
      expect(result[0].id).toBe(first.id);
    });
  });

  describe('formatCitations', () => {
    it('should format APA style', () => {
      const result = formatCitations([sampleCitation], 'apa');
      expect(result).toContain('Doe, J.');
      expect(result).toContain('2024');
      expect(result).toContain('Test Article');
      expect(result).toContain('example.com');
    });

    it('should format MLA style', () => {
      const result = formatCitations([sampleCitation], 'mla');
      expect(result).toContain('John Doe');
      expect(result).toContain('"Test Article."');
      expect(result).toContain('example.com');
    });

    it('should format IEEE style', () => {
      const result = formatCitations([sampleCitation], 'ieee');
      expect(result).toContain('[1]');
      expect(result).toContain('Test Article');
      expect(result).toContain('example.com');
    });

    it('should format inline style', () => {
      const result = formatCitations([sampleCitation, sampleCitation2], 'inline');
      expect(result).toContain('[1]');
      expect(result).toContain('[2]');
      expect(result).toContain('Test Article');
      expect(result).toContain('Another Article');
    });
  });

  describe('inlineCitationMarkers', () => {
    it('should replace [source:url] with numbered markers', () => {
      const text = 'This is a claim [source:https://example.com/article].';
      const result = inlineCitationMarkers(text, [sampleCitation]);
      expect(result).toContain('[1]');
      expect(result).not.toContain('[source:');
    });

    it('should handle multiple citations', () => {
      const text = 'Claim one [source:https://example.com/article]. Claim two [source:https://example.com/article2].';
      const result = inlineCitationMarkers(text, [sampleCitation, sampleCitation2]);
      expect(result).toContain('[1]');
      expect(result).toContain('[2]');
    });

    it('should not replace already numbered citations', () => {
      const text = 'This has [1] and [2] already.';
      const result = inlineCitationMarkers(text, [sampleCitation]);
      expect(result).toBe(text);
    });
  });

  describe('createCitationFromSearchResult', () => {
    it('should create citation from search result', () => {
      const result = { title: 'Search Result', url: 'https://search.com/r', snippet: 'Snippet', source: 'tavily' };
      const citation = createCitationFromSearchResult(result);
      expect(citation.title).toBe('Search Result');
      expect(citation.url).toBe('https://search.com/r');
      expect(citation.source).toBe('tavily');
      expect(citation.confidence).toBe(0.8);
      expect(citation.contentHash).toBeDefined();
    });

    it('should accept custom confidence', () => {
      const result = { title: 'Test', url: 'https://test.com', snippet: 'Snippet', source: 'test' };
      const citation = createCitationFromSearchResult(result, { confidence: 0.95 });
      expect(citation.confidence).toBe(0.95);
    });
  });

  describe('createCitationFromPageRead', () => {
    it('should create citation from page read result', () => {
      const result = { title: 'Page Title', url: 'https://page.com', content: 'Full page content here', source: 'jina-reader' };
      const citation = createCitationFromPageRead(result);
      expect(citation.title).toBe('Page Title');
      expect(citation.url).toBe('https://page.com');
      expect(citation.source).toBe('jina-reader');
      expect(citation.confidence).toBe(0.9);
      expect(citation.snippet.length).toBeLessThanOrEqual(500);
    });
  });
});