'use client';
import { apiRequest } from '../api';
import { storage } from '../storage';
import { chunkText } from './chunk';
import { fromBase64, quantize, search, toBase64, type Passage } from './rank';

// Your documents, kept on your device (and in your Google Drive backup like everything else). Free: embeddings come from a free-tier key,
// ranking runs in the browser. Only the few passages that match a question are sent along with it.

export const MAX_DOCS = 30;
export const MAX_DOC_CHARS = 400_000;
export const MAX_TOTAL_CHUNKS = 3000;
const INDEX_KEY = 'rag/index';
const docKey = (id: string) => 'rag/doc-' + id;

export interface DocMeta {
  id: string;
  title: string;
  source: string;
  addedAt: number;
  chars: number;
  chunks: number;
  /** Which embedding service built the vectors ('' = keyword search only). A question must use the same one. */
  embedder: string;
}
interface DocData {
  chunks: Array<{ t: string; e?: string }>;
}

export async function listDocs(): Promise<DocMeta[]> {
  const r = await storage.load<DocMeta[]>(INDEX_KEY);
  return Array.isArray(r.value) ? r.value : [];
}
const saveIndex = (docs: DocMeta[]) => storage.save(INDEX_KEY, docs);

async function embed(texts: string[], kind: 'passage' | 'query', provider?: string) {
  const r = await apiRequest<{ ok?: boolean; provider?: string; vectors?: number[][]; error?: string }>('/api/embed', { method: 'POST', body: { texts, kind, provider } });
  if (!r.ok || !r.data?.vectors) return { error: r.ok ? (r.data?.error ?? 'No vectors') : r.message };
  return { provider: r.data.provider!, vectors: r.data.vectors };
}

export interface AddResult {
  ok: boolean;
  doc?: DocMeta;
  error?: string;
  /** Added without embeddings (keyword search only) because no embedding key worked. */
  keywordOnly?: boolean;
}

export async function addDocument(title: string, text: string, source = 'pasted'): Promise<AddResult> {
  const docs = await listDocs();
  if (docs.length >= MAX_DOCS) return { ok: false, error: 'You can keep up to ' + MAX_DOCS + ' documents. Remove one first.' };
  if (text.length > MAX_DOC_CHARS) return { ok: false, error: 'This document is too long (limit ' + MAX_DOC_CHARS.toLocaleString() + ' characters).' };
  const pieces = chunkText(text);
  if (pieces.length === 0) return { ok: false, error: 'There is no text in this document.' };
  if (docs.reduce((n, d) => n + d.chunks, 0) + pieces.length > MAX_TOTAL_CHUNKS) return { ok: false, error: 'Your library is full. Remove a document first.' };
  // The library uses one embedding service: the one its first document used (vectors of different services cannot be compared).
  const wanted = docs.find((d) => d.embedder)?.embedder;
  const stored: DocData['chunks'] = pieces.map((t) => ({ t }));
  let embedder = '';
  for (let i = 0; i < pieces.length; i += 32) {
    const r = await embed(pieces.slice(i, i + 32), 'passage', wanted);
    if (!r.vectors) break;
    embedder = r.provider!;
    r.vectors.forEach((v, j) => { stored[i + j].e = toBase64(quantize(v).q); });
  }
  if (stored.some((c) => !c.e)) for (const c of stored) delete c.e;
  if (!stored[0].e) embedder = '';
  const meta: DocMeta = { id: crypto.randomUUID(), title: title.trim().slice(0, 120) || 'Untitled', source: source.slice(0, 200), addedAt: Date.now(), chars: text.length, chunks: pieces.length, embedder };
  const saved = await storage.save(docKey(meta.id), { chunks: stored } satisfies DocData);
  if (!saved.ok) return { ok: false, error: 'Saving the document failed.' };
  const idx = await saveIndex([meta, ...docs]);
  if (!idx.ok) return { ok: false, error: 'Saving the library list failed.' };
  return { ok: true, doc: meta, keywordOnly: !embedder };
}

export async function deleteDocument(id: string): Promise<void> {
  const docs = await listDocs();
  await saveIndex(docs.filter((d) => d.id !== id));
  await storage.remove(docKey(id));
}

/** The passages that best answer `query` (at most `k`, about `maxChars` in total). Falls back to keywords when embeddings are unavailable. */
export async function retrieve(query: string, k = 5, maxChars = 3500): Promise<Array<{ title: string; text: string }>> {
  const docs = await listDocs();
  if (docs.length === 0 || query.trim().length < 3) return [];
  const passages: Passage[] = [];
  for (const d of docs) {
    const r = await storage.load<DocData>(docKey(d.id));
    (r.value?.chunks ?? []).forEach((c, i) => passages.push({ id: d.id + ':' + i, doc: d.id, title: d.title, text: c.t, emb: c.e ? fromBase64(c.e) : undefined }));
  }
  let qEmb: Int8Array | null = null;
  const embedder = docs.find((d) => d.embedder)?.embedder;
  if (embedder) {
    const r = await Promise.race([embed([query.slice(0, 1000)], 'query', embedder), new Promise<{ error: string }>((res) => setTimeout(() => res({ error: 'slow' }), 5000))]);
    if ('vectors' in r && r.vectors) qEmb = quantize(r.vectors[0]).q;
  }
  const out: Array<{ title: string; text: string }> = [];
  let chars = 0;
  for (const h of search(passages, query, qEmb, k)) {
    if (chars + h.text.length > maxChars) continue;
    out.push({ title: h.title, text: h.text });
    chars += h.text.length;
  }
  return out;
}
