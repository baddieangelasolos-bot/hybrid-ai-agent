// Hybrid retrieval, no libraries: BM25 keyword ranking + cosine similarity on embeddings, fused with reciprocal rank fusion,
// then MMR so the top results are not near-copies of each other. Works with keywords alone when no embeddings are available.

export interface Passage {
  id: string;
  doc: string;
  title: string;
  text: string;
  /** int8-quantised embedding (see quantize). Absent = keyword search only for this passage. */
  emb?: Int8Array;
}

const STOP = new Set('the and for are was were with that this from have has had you your not but can will would should could about into over than then them they what when where which while who how why all any each more most some such only own same too very just also use uses used like want need please make made get got'.split(' '));
export const tokenize = (t: string): string[] => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));

export function quantize(v: number[]): { q: Int8Array; scale: number } {
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm) || 1;
  const q = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round((v[i] / norm) * 127)));
  return { q, scale: 127 };
}
export const toBase64 = (q: Int8Array): string => (typeof Buffer !== 'undefined' ? Buffer.from(q.buffer, q.byteOffset, q.byteLength).toString('base64') : btoa(String.fromCharCode(...new Uint8Array(q.buffer, q.byteOffset, q.byteLength))));
export const fromBase64 = (s: string): Int8Array => {
  const bin = typeof Buffer !== 'undefined' ? Uint8Array.from(Buffer.from(s, 'base64')) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return new Int8Array(bin.buffer);
};
export function cosine(a: Int8Array, b: Int8Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function bm25(passages: Passage[], query: string): number[] {
  const q = [...new Set(tokenize(query))];
  const docs = passages.map((p) => tokenize(p.title + ' ' + p.text));
  const N = docs.length || 1;
  const avg = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const t of q) df.set(t, docs.filter((d) => d.includes(t)).length);
  return docs.map((d) => {
    let s = 0;
    for (const t of q) {
      const f = d.filter((x) => x === t).length;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg)));
    }
    return s;
  });
}

const jacc = (a: string, b: string) => {
  const x = new Set(tokenize(a)), y = new Set(tokenize(b));
  let h = 0;
  for (const t of x) if (y.has(t)) h++;
  return x.size + y.size - h ? h / (x.size + y.size - h) : 0;
};

export interface Hit extends Passage {
  score: number;
}

export function search(passages: Passage[], query: string, queryEmb: Int8Array | null, k = 5): Hit[] {
  if (passages.length === 0) return [];
  const kw = bm25(passages, query);
  const sem = passages.map((p) => (queryEmb && p.emb ? cosine(queryEmb, p.emb) : -1));
  const rank = (scores: number[], ok: (s: number) => boolean) => {
    const order = scores.map((s, i) => ({ s, i })).filter((x) => ok(x.s)).sort((a, b) => b.s - a.s);
    const r = new Map<number, number>();
    order.forEach((x, pos) => r.set(x.i, pos + 1));
    return r;
  };
  const rk = rank(kw, (s) => s > 0), rs = rank(sem, (s) => s > 0.25);
  const fused = passages.map((_, i) => (rk.has(i) ? 1 / (60 + rk.get(i)!) : 0) + (rs.has(i) ? 1 / (60 + rs.get(i)!) : 0));
  const pool = fused.map((s, i) => ({ i, s })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k * 4);
  const out: Array<{ i: number; s: number }> = [];
  while (out.length < k && pool.length) {
    let best = 0, bestVal = -Infinity;
    pool.forEach((c, idx) => {
      const redundancy = out.length ? Math.max(...out.map((o) => jacc(passages[c.i].text, passages[o.i].text))) : 0;
      const val = 0.5 * (c.s / pool[0].s) - 0.5 * redundancy;
      if (val > bestVal) { bestVal = val; best = idx; }
    });
    out.push(pool.splice(best, 1)[0]);
  }
  return out.map((o) => ({ ...passages[o.i], score: o.s }));
}
