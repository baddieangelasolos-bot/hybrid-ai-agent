import { describe, expect, it } from 'vitest';
import { mergeFact } from '@/lib/memory';
import type { MemoryFact } from '@/lib/types';

const fact = (id: string, text: string, ts = 1000): MemoryFact => ({ id, fact: text, tag: 'other', ts });

describe('mergeFact', () => {
  it('adds a new fact at the front with defaults', () => {
    const { facts, added } = mergeFact([fact('a', 'Likes tea')], { fact: 'Uses Next.js' });
    expect(added).not.toBeNull();
    expect(facts[0].fact).toBe('Uses Next.js');
    expect(facts[0].tag).toBe('other');
    expect(facts[0].id).toBeTruthy();
    expect(facts).toHaveLength(2);
  });

  it('deduplicates case-insensitively on text and on explicit id', () => {
    const base = [fact('a', 'Likes tea')];
    expect(mergeFact(base, { fact: '  likes TEA  ' }).added).toBeNull();
    expect(mergeFact(base, { id: 'a', fact: 'Something else' }).added).toBeNull();
    expect(mergeFact(base, { id: 'a', fact: 'Something else' }).facts).toBe(base);
  });

  it('ignores empty facts and keeps the unchanged array', () => {
    const base = [fact('a', 'Likes tea')];
    const out = mergeFact(base, { fact: '   ' });
    expect(out.added).toBeNull();
    expect(out.facts).toBe(base);
  });

  it('caps the store at 200 facts, keeping the newest', () => {
    let facts: MemoryFact[] = [];
    for (let i = 0; i < 205; i++) {
      facts = mergeFact(facts, { fact: 'Fact number ' + i, ts: i }).facts;
    }
    expect(facts).toHaveLength(200);
    expect(facts[0].fact).toBe('Fact number 204');
    expect(facts.some((f) => f.fact === 'Fact number 0')).toBe(false);
  });
});
