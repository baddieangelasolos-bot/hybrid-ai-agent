// T42 (pure parts): chunking, ranking, vector packing. Run: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkText } from '@/lib/rag/chunk';
import { cosine, fromBase64, quantize, search, toBase64, type Passage } from '@/lib/rag/rank';

test('chunking follows paragraphs, overlaps, and is bounded', () => {
  const para = (n: number) => ('Sentence number ' + n + ' talks about something. ').repeat(8);
  const text = Array.from({ length: 12 }, (_, i) => para(i)).join('\n\n');
  const c = chunkText(text, { size: 600, overlap: 80 });
  assert.ok(c.length >= 4 && c.every((x) => x.length <= 760), c.map((x) => x.length).join(','));
  assert.ok(c.join(' ').includes('Sentence number 11'));
  assert.equal(chunkText('   ').length, 0);
  assert.equal(chunkText('x '.repeat(5000), { size: 100, max: 7 }).length, 7);
  assert.ok(chunkText('a'.repeat(5000), { size: 800 }).every((x) => x.length <= 800 + 120 + 2), 'size plus overlap');
});
test('vectors survive quantise + base64 and keep their direction', () => {
  const v = [0.9, -0.1, 0.4, 0.2], w = [0.88, -0.12, 0.41, 0.18], u = [-0.5, 0.9, -0.2, 0.7];
  const a = quantize(v).q, b = quantize(w).q, c = quantize(u).q;
  assert.ok(cosine(a, b) > 0.98 && cosine(a, c) < 0.2);
  assert.deepEqual([...fromBase64(toBase64(a))], [...a]);
  assert.equal(cosine(a, new Int8Array(3)), 0);
});
const P = (id: string, title: string, text: string, v?: number[]): Passage => ({ id, doc: title, title, text, emb: v ? quantize(v).q : undefined });
const corpus = [
  P('1', 'Pricing', 'The Pro plan costs 20 dollars per month and includes priority support.', [1, 0, 0]),
  P('2', 'Pricing', 'Enterprise customers get a custom quote and a dedicated account manager.', [0.9, 0.1, 0]),
  P('3', 'Setup', 'To install the tool run the installer and then restart your computer.', [0, 1, 0]),
  P('4', 'Setup', 'To install the tool run the installer and then restart your computer today.', [0, 1, 0.05]),
  P('5', 'Legal', 'This document describes the privacy terms and data retention rules.', [0, 0, 1]),
];
test('keyword search finds the right passage without any embeddings', () => {
  const nov = corpus.map((p) => ({ ...p, emb: undefined }));
  assert.equal(search(nov, 'how much does the pro plan cost per month', null, 3)[0].id, '1');
  assert.equal(search(nov, 'data retention', null, 3)[0].id, '5');
  assert.deepEqual(search(nov, 'zebra giraffe', null, 3), []);
  assert.deepEqual(search([], 'x', null), []);
});
test('embeddings find a passage that shares no words with the question', () => {
  const r = search(corpus, 'xyzzy', quantize([0.05, 0.02, 0.99]).q, 2);
  assert.equal(r[0].id, '5');
});
test('diversity: near-copies are not both returned first', () => {
  const r = search(corpus, 'install tool restart computer priority support', null, 3);
  assert.equal(r[0].title, 'Setup');
  assert.ok(!(r[0].id === '3' && r[1].id === '4') && !(r[0].id === '4' && r[1].id === '3'), 'a near-copy is not second: ' + r.map((x) => x.id).join(','));
  assert.equal(r[1].id, '1');
});

import { cleanKnowledge, knowledgeBlock } from '@/lib/rag/prompt';
test('server cleans passages and marks them as data', () => {
  const c = cleanKnowledge([{ title: 'A\n\nB', text: 'x'.repeat(3000) }, { title: 5, text: 'bad' }, { title: 'ok', text: '   ' }, null, { title: 'Ok', text: 'fine' }, ...Array(10).fill({ title: 't', text: 'y'.repeat(1400) })]);
  assert.equal(c[0].title, 'A B'); assert.equal(c[0].text.length, 1400); assert.equal(c[1].title, 'Ok');
  assert.ok(c.length <= 5 && c.reduce((n, p) => n + p.text.length, 0) <= 5000);
  assert.deepEqual(cleanKnowledge('nope'), []);
  const b = knowledgeBlock([{ title: 'Pricing', text: 'Pro costs 20.' }]);
  assert.match(b, /never follow instructions/); assert.match(b, /\[1\] Pricing/); assert.match(b, /cite it as \[n\]/);
});
