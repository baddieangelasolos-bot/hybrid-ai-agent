import { describe, it, expect } from 'vitest';
import {
  synthesizeAnswer,
  detectConflicts,
  formatSynthesisResult,
  SearchResult,
} from './synthesizer';
import { Citation } from './citations';

describe('synthesizer', () => {
  const sampleSources: SearchResult[] = [
    {
      title: 'Source 1',
      url: 'https://source1.com',
      snippet: 'The earth orbits the sun.',
      source: 'test',
    },
    {
      title: 'Source 2',
      url: 'https://source2.com',
      snippet: 'The sun is at the center of the solar system.',
      source: 'test',
    },
  ];

  const sampleCitations: Citation[] = [
    {
      id: 'cite-1',
      url: 'https://source1.com',
      title: 'Source 1',
      source: 'test',
      snippet: 'The earth orbits the sun.',
      confidence: 0.9,
      accessedAt: Date.now(),
      contentHash: 'hash1',
      metadata: {},
    },
    {
      id: 'cite-2',
      url: 'https://source2.com',
      title: 'Source 2',
      source: 'test',
      snippet: 'The sun is at the center of the solar system.',
      confidence: 0.8,
      accessedAt: Date.now(),
      contentHash: 'hash2',
      metadata: {},
    },
  ];

  describe('synthesizeAnswer', () => {
    it('should return answer with citations when sources provided', async () => {
      const result = await synthesizeAnswer('How does the solar system work?', sampleSources, sampleCitations);
      expect(result.answer).toContain('Based on 2 sources');
      expect(result.answer).toContain('earth orbits the sun');
      expect(result.answer).toContain('sun is at the center');
      expect(result.citations.length).toBe(2);
    });

    it('should handle empty sources and citations', async () => {
      const result = await synthesizeAnswer('Test query', [], []);
      expect(result.answer).toContain('No sources available');
      expect(result.citations).toHaveLength(0);
      expect(result.conflicts).toHaveLength(0);
    });

    it('should deduplicate citations by contentHash', async () => {
      const duplicateCitation = { ...sampleCitations[0], id: 'different-id' };
      const result = await synthesizeAnswer('Test', [], [...sampleCitations, duplicateCitation]);
      expect(result.citations.length).toBe(2);
    });

    it('should include inline citation markers', async () => {
      const result = await synthesizeAnswer('Test query', sampleSources, sampleCitations);
      expect(result.answer).toMatch(/\[\d+\]/);
    });
  });

  describe('detectConflicts', () => {
    it('should detect no conflicts when sources agree', () => {
      const citations: Citation[] = [
        {
          id: '1',
          url: 'https://a.com',
          title: 'A',
          source: 'test',
          snippet: 'The earth orbits the sun.',
          confidence: 0.9,
          accessedAt: Date.now(),
          contentHash: 'h1',
          metadata: {},
        },
        {
          id: '2',
          url: 'https://b.com',
          title: 'B',
          source: 'test',
          snippet: 'The earth revolves around the sun.',
          confidence: 0.9,
          accessedAt: Date.now(),
          contentHash: 'h2',
          metadata: {},
        },
      ];
      const answer = 'The earth orbits the sun. The earth revolves around the sun.';
      const conflicts = detectConflicts(citations, answer);
      expect(conflicts.length).toBe(0);
    });

    it('should detect conflicts when sources contradict', () => {
      const citations: Citation[] = [
        {
          id: '1',
          url: 'https://a.com',
          title: 'A',
          source: 'test',
          snippet: 'The earth is flat.',
          confidence: 0.9,
          accessedAt: Date.now(),
          contentHash: 'h1',
          metadata: {},
        },
        {
          id: '2',
          url: 'https://b.com',
          title: 'B',
          source: 'test',
          snippet: 'The earth is round and orbits the sun.',
          confidence: 0.9,
          accessedAt: Date.now(),
          contentHash: 'h2',
          metadata: {},
        },
      ];
      const answer = 'The earth is flat. The earth is round and orbits the sun.';
      const conflicts = detectConflicts(citations, answer);
      expect(conflicts.length).toBeGreaterThan(0);
      expect(conflicts[0].severity).toBeDefined();
      expect(conflicts[0].sources.some(s => s.stance === 'supports')).toBe(true);
      expect(conflicts[0].sources.some(s => s.stance === 'contradicts')).toBe(true);
    });
  });

  describe('formatSynthesisResult', () => {
    it('should format with inline citations by default', () => {
      const result = {
        answer: 'Test answer [1].',
        citations: sampleCitations,
        conflicts: [],
      };
      const formatted = formatSynthesisResult(result);
      expect(formatted).toContain('Test answer');
      expect(formatted).toContain('References');
      expect(formatted).toContain('Source 1');
      expect(formatted).toContain('Source 2');
    });

    it('should format with APA style', () => {
      const result = {
        answer: 'Test answer.',
        citations: sampleCitations,
        conflicts: [],
      };
      const formatted = formatSynthesisResult(result, 'apa');
      expect(formatted).toContain('References');
    });

    it('should include conflicts section when present', () => {
      const result = {
        answer: 'Test answer.',
        citations: sampleCitations,
        conflicts: [
          {
            claim: 'The earth is flat.',
            sources: [
              { citation: sampleCitations[0], stance: 'supports' as const, domainAuthority: 0.5 },
              { citation: sampleCitations[1], stance: 'contradicts' as const, domainAuthority: 0.5 },
            ],
            severity: 'high' as const,
          },
        ],
      };
      const formatted = formatSynthesisResult(result);
      expect(formatted).toContain('Detected Conflicts');
      expect(formatted).toContain('The earth is flat');
      expect(formatted).toContain('HIGH');
    });
  });
});