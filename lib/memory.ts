import { storage } from './storage';
import type { MemoryFact, MemoryCategory } from './types';

const KEY = 'memory/facts';
const CATEGORIES_KEY = 'memory/categories';
const MAX_FACTS = 200;
const SIMILARITY_THRESHOLD = 0.85;
const DEFAULT_CATEGORY = 'other';

export interface MemorySource {
  id: string;
  type: 'user' | 'agent' | 'system' | 'task';
  createdAt: number;
}

export interface VerifiedMemoryFact extends MemoryFact {
  source?: MemorySource;
}

const defaultCategories = new Map<string, MemoryCategory>([
  ['preference', { id: 'preference', name: 'Preference', description: 'User preferences and settings', color: '#3b82f6', icon: 'heart' }],
  ['project', { id: 'project', name: 'Project', description: 'Project-specific information', color: '#10b981', icon: 'folder' }],
  ['profile', { id: 'profile', name: 'Profile', description: 'User profile and identity', color: '#f59e0b', icon: 'user' }],
  ['other', { id: 'other', name: 'Other', description: 'Miscellaneous facts', color: '#6b7280', icon: 'tag' }],
]);

const categories = new Map<string, MemoryCategory>(defaultCategories);

async function persist(facts: MemoryFact[]): Promise<MemoryFact[]> {
  const trimmed = facts.slice(0, MAX_FACTS);
  await storage.save(KEY, trimmed);
  const verification = await loadFacts();
  if (verification.length !== trimmed.length) {
    throw new Error('Memory write verification failed: read-back count mismatch');
  }
  return trimmed;
}

async function persistCategories(): Promise<void> {
  const categoriesArray = Array.from(categories.values());
  await storage.save(CATEGORIES_KEY, categoriesArray);
}

export async function loadCategories(): Promise<MemoryCategory[]> {
  const res = await storage.load<MemoryCategory[]>(CATEGORIES_KEY);
  if (Array.isArray(res.value)) {
    const loaded = new Map(res.value.map(c => [c.id, c]));
    for (const [id, cat] of loaded) {
      categories.set(id, cat);
    }
    return Array.from(categories.values());
  }
  await persistCategories();
  return Array.from(defaultCategories.values());
}

export function getCategories(): MemoryCategory[] {
  return Array.from(categories.values());
}

export function getCategory(id: string): MemoryCategory | undefined {
  return categories.get(id);
}

export async function createCategory(category: Omit<MemoryCategory, 'id'> & { id?: string }): Promise<MemoryCategory> {
  const id = category.id ?? crypto.randomUUID();
  const newCategory: MemoryCategory = { ...category, id };
  categories.set(id, newCategory);
  await persistCategories();
  return newCategory;
}

export async function updateCategory(id: string, updates: Partial<Omit<MemoryCategory, 'id'>>): Promise<MemoryCategory | undefined> {
  const existing = categories.get(id);
  if (!existing) return undefined;
  const updated: MemoryCategory = { ...existing, ...updates };
  categories.set(id, updated);
  await persistCategories();
  return updated;
}

export async function deleteCategory(id: string): Promise<boolean> {
  if (defaultCategories.has(id)) return false;
  const deleted = categories.delete(id);
  if (deleted) await persistCategories();
  return deleted;
}

export async function loadFacts(): Promise<MemoryFact[]> {
  const res = await storage.load<MemoryFact[]>(KEY);
  return Array.isArray(res.value) ? res.value : [];
}

async function generateEmbeddingHuggingFace(text: string): Promise<number[]> {
  const apiKey = process.env.HUGGINGFACE_API_KEY;
  if (!apiKey) throw new Error('HUGGINGFACE_API_KEY not configured');

  const response = await fetch(
    'https://api-inference.huggingface.co/pipeline/feature-extraction/sentence-transformers/all-MiniLM-L6-v2',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: text, options: { wait_for_model: true } }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`HuggingFace API error: ${error}`);
  }

  const result = await response.json();
  return Array.isArray(result[0]) ? result[0] : result;
}

async function generateEmbeddingOllama(text: string): Promise<number[]> {
  const ollamaUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434';

  const response = await fetch(`${ollamaUrl}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'nomic-embed-text', prompt: text }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Ollama API error: ${error}`);
  }

  const result = await response.json();
  return result.embedding;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const provider = process.env.EMBEDDING_PROVIDER ?? 'huggingface';

  try {
    if (provider === 'ollama') {
      return await generateEmbeddingOllama(text);
    }
    return await generateEmbeddingHuggingFace(text);
  } catch (e) {
    console.error('Embedding generation failed:', e);
    throw e;
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function findSimilarFacts(text: string, threshold = SIMILARITY_THRESHOLD): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  if (facts.length === 0) return [];

  const queryEmbedding = await generateEmbedding(text);

  const similar: { fact: MemoryFact; similarity: number }[] = [];
  for (const fact of facts) {
    if (!fact.embedding) continue;
    const similarity = cosineSimilarity(queryEmbedding, fact.embedding);
    if (similarity >= threshold) {
      similar.push({ fact, similarity });
    }
  }

  similar.sort((a, b) => b.similarity - a.similarity);
  return similar.map(({ fact }) => fact);
}

export async function mergeFacts(factIds: string[]): Promise<MemoryFact> {
  if (factIds.length < 2) throw new Error('Need at least 2 facts to merge');

  const facts = await loadFacts();
  const toMerge = facts.filter((f) => factIds.includes(f.id));
  if (toMerge.length !== factIds.length) throw new Error('Some fact IDs not found');

  const mergedText = toMerge.map((f) => f.fact).join('; ');
  const mergedCategoryId = toMerge[0].categoryId ?? DEFAULT_CATEGORY;
  const mergedTag = toMerge[0].tag;
  const mergedTs = Math.max(...toMerge.map((f) => f.ts));

  const embedding = await generateEmbedding(mergedText);

  const merged: MemoryFact = {
    id: crypto.randomUUID(),
    fact: mergedText,
    categoryId: mergedCategoryId,
    tag: mergedTag,
    ts: mergedTs,
    embedding,
  };

  const remaining = facts.filter((f) => !factIds.includes(f.id));
  await persist([merged, ...remaining]);

  return merged;
}

export async function addFact(input: { id?: string; fact: string; categoryId?: string; tag?: string; ts?: number; source?: 'user' | 'agent' | 'system' | 'task' }): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const normalized = input.fact.trim().toLowerCase();

  if (facts.some((f) => f.fact.trim().toLowerCase() === normalized || (input.id !== undefined && f.id === input.id))) return facts;

  let embedding: number[] | undefined;
  try {
    embedding = await generateEmbedding(input.fact.trim());
  } catch (e) {
    console.warn('Failed to generate embedding for fact, proceeding without:', e);
  }

  const similar = embedding ? await findSimilarFacts(input.fact.trim(), SIMILARITY_THRESHOLD) : [];
  if (similar.length > 0) {
    console.log(`Semantic duplicate detected for: ${input.fact}`);
    return facts;
  }

  const next: MemoryFact = {
    id: input.id ?? crypto.randomUUID(),
    fact: input.fact.trim(),
    categoryId: input.categoryId ?? DEFAULT_CATEGORY,
    tag: input.tag,
    ts: input.ts ?? Date.now(),
    embedding,
    ...(input.source ? { source: { id: crypto.randomUUID(), type: input.source, createdAt: Date.now() } as any } : {}),
  };

  const updated = await persist([next, ...facts]);

  const persisted = updated.find((f) => f.id === next.id);
  if (!persisted) {
    throw new Error('Memory write verification failed: fact not found after persist');
  }

  return updated;
}

export async function updateFact(id: string, fact: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const text = fact.trim();
  if (!text) return facts;

  let embedding: number[] | undefined;
  try {
    embedding = await generateEmbedding(text);
  } catch (e) {
    console.warn('Failed to generate embedding for updated fact:', e);
  }

  const updated = await persist(
    facts.map((f) => (f.id === id ? { ...f, fact: text, ts: Date.now(), embedding } : f))
  );

  const persisted = updated.find((f) => f.id === id);
  if (!persisted || persisted.fact !== text) {
    throw new Error('Memory write verification failed: fact not updated');
  }

  return updated;
}

export async function deleteFact(id: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const before = facts.length;

  const updated = await persist(facts.filter((f) => f.id !== id));

  if (updated.length !== before - 1 && before > 0) {
    throw new Error('Memory write verification failed: deletion did not reduce fact count');
  }

  return updated;
}

export function factsForPrompt(facts: MemoryFact[], max = 10): string[] {
  return [...facts]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, max)
    .map((f) => f.fact);
}

export async function getMemoryInsights(): Promise<{
  facts: MemoryFact[];
  tags: Record<string, number>;
  total: number;
  byCategory: Record<string, MemoryFact[]>;
}> {
  const facts = await loadFacts();
  const tags: Record<string, number> = {};
  const byCategory: Record<string, MemoryFact[]> = {};
  for (const f of facts) {
    const catId = f.categoryId ?? 'untagged';
    tags[catId] = (tags[catId] ?? 0) + 1;
    if (!byCategory[catId]) byCategory[catId] = [];
    byCategory[catId].push(f);
  }
  for (const cat of Object.keys(byCategory)) {
    byCategory[cat].sort((a, b) => b.ts - a.ts);
  }
  return {
    facts: [...facts].sort((a, b) => b.ts - a.ts),
    tags,
    total: facts.length,
    byCategory,
  };
}

export async function searchFacts(query: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const q = query.toLowerCase();
  return facts.filter((f) => f.fact.toLowerCase().includes(q)).sort((a, b) => b.ts - a.ts);
}

export async function getFactsByCategory(categoryId: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  return facts.filter((f) => f.categoryId === categoryId).sort((a, b) => b.ts - a.ts);
}

export async function searchFactsByCategory(query: string, categoryId: string): Promise<MemoryFact[]> {
  const facts = await loadFacts();
  const q = query.toLowerCase();
  return facts
    .filter((f) => f.categoryId === categoryId && f.fact.toLowerCase().includes(q))
    .sort((a, b) => b.ts - a.ts);
}

export async function getCategoryStats(): Promise<{ categoryId: string; count: number }[]> {
  const facts = await loadFacts();
  const stats: Record<string, number> = {};
  for (const f of facts) {
    const catId = f.categoryId ?? 'untagged';
    stats[catId] = (stats[catId] ?? 0) + 1;
  }
  return Object.entries(stats)
    .map(([categoryId, count]) => ({ categoryId, count }))
    .sort((a, b) => b.count - a.count);
}