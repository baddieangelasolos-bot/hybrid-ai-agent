import { describe, expect, it } from 'vitest';
import { parseExport, stripSecrets } from '@/lib/import-export';

describe('stripSecrets', () => {
  it('removes secret-like keys at any depth', () => {
    const input = {
      ok: 1,
      apiKey: 'sk-nope',
      nested: { sessionToken: 't', keep: 'yes', deeper: [{ authorization: 'x', value: 2 }] },
    };
    expect(stripSecrets(input)).toEqual({
      ok: 1,
      nested: { keep: 'yes', deeper: [{ value: 2 }] },
    });
  });

  it('passes through primitives and arrays', () => {
    expect(stripSecrets(5)).toBe(5);
    expect(stripSecrets(null)).toBe(null);
    expect(stripSecrets(['a', 1])).toEqual(['a', 1]);
  });
});

describe('parseExport', () => {
  const valid = {
    version: 2,
    exportedAt: '2025-01-01T00:00:00.000Z',
    app: 'Hybrid AI Agent',
    memory: [{ id: 'f1', fact: 'likes tea', ts: 1 }],
    profile: { name: 'Sam' },
    threads: [{ meta: { id: 't1', title: 'Chat', updatedAt: 5 }, messages: [{ role: 'user', content: 'hi' }] }],
  };

  it('accepts a version 2 export and strips secrets', () => {
    const raw = JSON.stringify({ ...valid, apiKey: 'sk-nope' });
    const r = parseExport(raw);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.version).toBe(2);
      expect(r.data.threads).toHaveLength(1);
      expect(r.data.threads[0].meta.id).toBe('t1');
    }
  });

  it('accepts a legacy version 1 export (missing version field)', () => {
    const legacy = { app: 'Hybrid AI Agent', threads: valid.threads, memory: [] };
    const r = parseExport(JSON.stringify(legacy));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.version).toBe(1);
  });

  it('rejects exports from a newer app version', () => {
    const r = parseExport(JSON.stringify({ ...valid, version: 3 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('newer');
  });

  it('rejects invalid JSON and wrong shapes', () => {
    expect(parseExport('not json').ok).toBe(false);
    expect(parseExport('{"a":1}').ok).toBe(false);
    expect(parseExport('{"threads":"nope"}').ok).toBe(false);
  });

  it('drops thread entries without a usable meta', () => {
    const raw = JSON.stringify({ version: 1, threads: [valid.threads[0], { meta: null, messages: [] }, { messages: [] }] });
    const r = parseExport(raw);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.threads).toHaveLength(1);
  });
});
