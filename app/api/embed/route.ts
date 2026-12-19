import { NextResponse } from 'next/server';
import { safeFetch } from '@/lib/safe-fetch';
import { redactSecrets } from '@/lib/security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Kind = 'passage' | 'query';
interface Embedder {
  id: 'gemini' | 'mistral' | 'nvidia';
  model: string;
  env: string;
  run(texts: string[], kind: Kind, key: string): Promise<number[][]>;
}

const post = async (url: string, headers: Record<string, string>, body: unknown) => {
  const r = await safeFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), timeoutMs: 40000, maxBytes: 4_000_000, maxRedirects: 0 });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + redactSecrets(r.text).slice(0, 120));
  return JSON.parse(r.text) as Record<string, unknown>;
};
const vecs = (rows: unknown, pick: (x: Record<string, unknown>) => unknown): number[][] => {
  const out = (Array.isArray(rows) ? rows : []).map((x) => pick(x as Record<string, unknown>));
  if (!out.length || out.some((v) => !Array.isArray(v) || v.some((n) => typeof n !== 'number'))) throw new Error('Unexpected embedding reply');
  return out as number[][];
};

// All three have a free tier without a card. Their vector spaces differ, so the document store remembers which one it used.
const EMBEDDERS: Embedder[] = [
  {
    id: 'gemini', model: 'gemini-embedding-001', env: 'GEMINI_API_KEY',
    run: async (texts, kind, key) => {
      const j = await post('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents', { 'x-goog-api-key': key }, {
        requests: texts.map((t) => ({ model: 'models/gemini-embedding-001', content: { parts: [{ text: t }] }, taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT', outputDimensionality: 768 })),
      });
      return vecs(j.embeddings, (x) => x.values);
    },
  },
  {
    id: 'mistral', model: 'mistral-embed', env: 'MISTRAL_API_KEY',
    run: async (texts, _k, key) => vecs((await post('https://api.mistral.ai/v1/embeddings', { Authorization: 'Bearer ' + key }, { model: 'mistral-embed', input: texts })).data, (x) => x.embedding),
  },
  {
    id: 'nvidia', model: 'nvidia/nv-embedqa-e5-v5', env: 'NVIDIA_API_KEY',
    run: async (texts, kind, key) => vecs((await post('https://integrate.api.nvidia.com/v1/embeddings', { Authorization: 'Bearer ' + key }, { model: 'nvidia/nv-embedqa-e5-v5', input: texts, input_type: kind, truncate: 'END' })).data, (x) => x.embedding),
  },
];

/** POST { texts, kind: 'passage' | 'query', provider? }. With `provider` set only that one is used (a store must not mix vector spaces). */
export async function POST(req: Request) {
  let b: { texts?: unknown; kind?: unknown; provider?: unknown };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Bad request.' }, { status: 400 });
  }
  const texts = Array.isArray(b.texts) ? b.texts.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.slice(0, 2500)) : [];
  if (texts.length === 0 || texts.length > 32 || texts.join('').length > 40000) return NextResponse.json({ ok: false, error: 'Send 1 to 32 texts (at most 40,000 characters).' }, { status: 400 });
  const kind: Kind = b.kind === 'query' ? 'query' : 'passage';
  const forced = typeof b.provider === 'string' ? b.provider : null;
  const list = EMBEDDERS.filter((e) => (!forced || e.id === forced) && process.env[e.env]?.trim());
  if (list.length === 0) return NextResponse.json({ ok: false, error: forced ? 'The embedding service this library was built with (' + forced + ') is not available now.' : 'No embedding key is set. Add a free Gemini, Mistral or NVIDIA key; search still works by keywords.' }, { status: 503 });
  const errors: string[] = [];
  for (const e of list) {
    try {
      const vectors = await e.run(texts, kind, process.env[e.env]!.trim());
      if (vectors.length !== texts.length) throw new Error('Wrong number of vectors');
      return NextResponse.json({ ok: true, provider: e.id, model: e.model, dims: vectors[0].length, vectors });
    } catch (err) {
      errors.push(e.id + ': ' + redactSecrets(err instanceof Error ? err.message : 'failed').slice(0, 100));
    }
  }
  return NextResponse.json({ ok: false, error: 'Embedding failed (' + errors.join('; ') + '). Keyword search still works.' }, { status: 502 });
}
