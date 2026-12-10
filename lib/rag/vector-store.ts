/**
 * Vector store interface with multiple adapters:
 * - Vercel KV (serverless-friendly)
 * - Local ChromaDB (via HTTP)
 * - In-memory with persistence (filesystem)
 */

import { getStorageAdapter, type StorageAdapter } from '@/lib/storage-adapter';
import type { DocumentChunk } from './ingestion';

export interface VectorStoreConfig {
  collectionName: string;
  dimension: number;
  distanceMetric?: 'cosine' | 'euclidean' | 'dot';
}

export interface VectorRecord {
  id: string;
  vector: number[];
  metadata: Record<string, unknown>;
  document: string;
}

export interface SearchResult {
  id: string;
  score: number;
  document: string;
  metadata: Record<string, unknown>;
  vector?: number[];
}

export interface SearchOptions {
  topK: number;
  filter?: Record<string, unknown>;
  includeVectors?: boolean;
  minScore?: number;
}

export interface VectorStore {
  initialize(config: VectorStoreConfig): Promise<void>;
  upsert(records: VectorRecord[]): Promise<void>;
  search(queryVector: number[], options: SearchOptions): Promise<SearchResult[]>;
  delete(ids: string[]): Promise<void>;
  deleteByFilter(filter: Record<string, unknown>): Promise<number>;
  get(id: string): Promise<VectorRecord | null>;
  list(options?: { limit?: number; offset?: number; filter?: Record<string, unknown> }): Promise<VectorRecord[]>;
  count(): Promise<number>;
  clear(): Promise<void>;
  persist(): Promise<void>;
  getConfig(): VectorStoreConfig | null;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function dotProduct(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

class InMemoryVectorStore implements VectorStore {
  private records: Map<string, VectorRecord> = new Map();
  private config: VectorStoreConfig | null = null;
  private storage: StorageAdapter | null = null;
  private storageKey: string = '';
  private persistenceEnabled = true;

  async initialize(config: VectorStoreConfig): Promise<void> {
    this.config = config;
    this.storageKey = `rag/vectors/${config.collectionName}`;
    this.storage = await getStorageAdapter();
    await this.loadFromStorage();
  }

  private async loadFromStorage(): Promise<void> {
    if (!this.storage) return;
    try {
      const data = await this.storage.load<{ records: VectorRecord[]; config: VectorStoreConfig }>(this.storageKey);
      if (data?.records) {
        for (const record of data.records) {
          this.records.set(record.id, record);
        }
      }
      if (data?.config) this.config = data.config;
    } catch {
      // Ignore load errors
    }
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    for (const record of records) {
      if (this.config && record.vector.length !== this.config.dimension) {
        throw new Error(`Vector dimension mismatch: expected ${this.config.dimension}, got ${record.vector.length}`);
      }
      this.records.set(record.id, record);
    }
    if (this.persistenceEnabled) await this.persist();
  }

  async search(queryVector: number[], options: SearchOptions): Promise<SearchResult[]> {
    if (!this.config) throw new Error('Vector store not initialized');
    
    const results: SearchResult[] = [];
    const distanceFn = this.getDistanceFunction();
    
    for (const record of this.records.values()) {
      if (options.filter && !this.matchesFilter(record.metadata, options.filter)) continue;
      
      const score = distanceFn(queryVector, record.vector);
      const normalizedScore = this.config.distanceMetric === 'cosine' ? score : 1 / (1 + score);
      
      if (options.minScore && normalizedScore < options.minScore) continue;
      
      results.push({
        id: record.id,
        score: normalizedScore,
        document: record.document,
        metadata: record.metadata,
        vector: options.includeVectors ? record.vector : undefined,
      });
    }
    
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, options.topK);
  }

  private getDistanceFunction(): (a: number[], b: number[]) => number {
    switch (this.config?.distanceMetric) {
      case 'euclidean': return euclideanDistance;
      case 'dot': return dotProduct;
      case 'cosine':
      default: return cosineSimilarity;
    }
  }

  private matchesFilter(metadata: Record<string, unknown>, filter: Record<string, unknown>): boolean {
    for (const [key, value] of Object.entries(filter)) {
      if (metadata[key] !== value) return false;
    }
    return true;
  }

  async delete(ids: string[]): Promise<void> {
    for (const id of ids) this.records.delete(id);
    if (this.persistenceEnabled) await this.persist();
  }

  async deleteByFilter(filter: Record<string, unknown>): Promise<number> {
    let count = 0;
    for (const [id, record] of this.records.entries()) {
      if (this.matchesFilter(record.metadata, filter)) {
        this.records.delete(id);
        count++;
      }
    }
    if (count > 0 && this.persistenceEnabled) await this.persist();
    return count;
  }

  async get(id: string): Promise<VectorRecord | null> {
    return this.records.get(id) ?? null;
  }

  async list(options: { limit?: number; offset?: number; filter?: Record<string, unknown> } = {}): Promise<VectorRecord[]> {
    let results = [...this.records.values()];
    if (options.filter) {
      results = results.filter(r => this.matchesFilter(r.metadata, options.filter!));
    }
    if (options.offset) results = results.slice(options.offset);
    if (options.limit) results = results.slice(0, options.limit);
    return results;
  }

  async count(): Promise<number> {
    return this.records.size;
  }

  async clear(): Promise<void> {
    this.records.clear();
    if (this.persistenceEnabled) await this.persist();
  }

  async persist(): Promise<void> {
    if (!this.storage || !this.config) return;
    try {
      const data = {
        records: [...this.records.values()],
        config: this.config,
      };
      await this.storage.save(this.storageKey, data);
    } catch (e) {
      console.error('[vector-store] Failed to persist:', e);
    }
  }

  getConfig(): VectorStoreConfig | null {
    return this.config;
  }

  setPersistence(enabled: boolean): void {
    this.persistenceEnabled = enabled;
  }
}

class VercelKVVectorStore implements VectorStore {
  private config: VectorStoreConfig | null = null;
  private kv: any = null;
  private collectionPrefix: string = '';

  async initialize(config: VectorStoreConfig): Promise<void> {
    this.config = config;
    this.collectionPrefix = `rag:vec:${config.collectionName}`;
    
    if (process.env.VERCEL_KV_URL) {
      try {
        const { kv } = await import('@vercel/kv');
        this.kv = kv;
      } catch {
        throw new Error('Vercel KV not available. Set VERCEL_KV_URL or use another adapter.');
      }
    } else {
      throw new Error('VERCEL_KV_URL not configured');
    }
  }

  private getRecordKey(id: string): string {
    return `${this.collectionPrefix}:rec:${id}`;
  }

  private getIndexKey(): string {
    return `${this.collectionPrefix}:idx`;
  }

  private getConfigKey(): string {
    return `${this.collectionPrefix}:cfg`;
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    if (!this.kv || !this.config) throw new Error('KV vector store not initialized');
    
    const pipeline: Array<Promise<unknown>> = [];
    for (const record of records) {
      if (record.vector.length !== this.config.dimension) {
        throw new Error(`Vector dimension mismatch: expected ${this.config.dimension}, got ${record.vector.length}`);
      }
      pipeline.push(this.kv.set(this.getRecordKey(record.id), JSON.stringify(record)));
    }
    await Promise.all(pipeline);
  }

  async search(queryVector: number[], options: SearchOptions): Promise<SearchResult[]> {
    if (!this.kv || !this.config) throw new Error('KV vector store not initialized');
    
    const allKeys = await this.listAllKeys();
    const results: SearchResult[] = [];
    const distanceFn = this.getDistanceFunction();
    
    for (const key of allKeys) {
      const data = await this.kv.get(key);
      if (!data) continue;
      
      const record = JSON.parse(data) as VectorRecord;
      if (options.filter && !this.matchesFilter(record.metadata, options.filter)) continue;
      
      const score = distanceFn(queryVector, record.vector);
      const normalizedScore = this.config.distanceMetric === 'cosine' ? score : 1 / (1 + score);
      
      if (options.minScore && normalizedScore < options.minScore) continue;
      
      results.push({
        id: record.id,
        score: normalizedScore,
        document: record.document,
        metadata: record.metadata,
        vector: options.includeVectors ? record.vector : undefined,
      });
    }
    
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, options.topK);
  }

  private async listAllKeys(): Promise<string[]> {
    if (!this.kv) return [];
    if (!this.kv.zrange) {
      // Fallback: scan all keys (not efficient for large datasets)
      const configData = await this.kv.get(this.getConfigKey());
      if (!configData) return [];
      // We'd need a better indexing strategy for production
      return [];
    }
    // Use sorted set for efficient listing
    const indexData = await this.kv.zrange(this.getIndexKey(), 0, -1);
    return indexData?.map((d: { value: string }) => d.value) ?? [];
  }

  private getDistanceFunction(): (a: number[], b: number[]) => number {
    switch (this.config?.distanceMetric) {
      case 'euclidean': return euclideanDistance;
      case 'dot': return dotProduct;
      case 'cosine':
      default: return cosineSimilarity;
    }
  }

  private matchesFilter(metadata: Record<string, unknown>, filter: Record<string, unknown>): boolean {
    for (const [key, value] of Object.entries(filter)) {
      if (metadata[key] !== value) return false;
    }
    return true;
  }

  async delete(ids: string[]): Promise<void> {
    if (!this.kv) throw new Error('KV vector store not initialized');
    await Promise.all(ids.map(id => this.kv!.del(this.getRecordKey(id))));
  }

  async deleteByFilter(filter: Record<string, unknown>): Promise<number> {
    if (!this.kv) throw new Error('KV vector store not initialized');
    const allKeys = await this.listAllKeys();
    let count = 0;
    for (const key of allKeys) {
      const data = await this.kv.get(key);
      if (!data) continue;
      const record = JSON.parse(data) as VectorRecord;
      if (this.matchesFilter(record.metadata, filter)) {
        await this.kv.del(key);
        count++;
      }
    }
    return count;
  }

  async get(id: string): Promise<VectorRecord | null> {
    if (!this.kv) throw new Error('KV vector store not initialized');
    const data = await this.kv.get(this.getRecordKey(id));
    return data ? JSON.parse(data) : null;
  }

  async list(options: { limit?: number; offset?: number; filter?: Record<string, unknown> } = {}): Promise<VectorRecord[]> {
    if (!this.kv) throw new Error('KV vector store not initialized');
    const allKeys = await this.listAllKeys();
    const results: VectorRecord[] = [];
    for (const key of allKeys) {
      const data = await this.kv.get(key);
      if (!data) continue;
      const record = JSON.parse(data) as VectorRecord;
      if (options.filter && !this.matchesFilter(record.metadata, options.filter)) continue;
      results.push(record);
    }
    if (options.offset) results.splice(0, options.offset);
    if (options.limit) results.splice(options.limit);
    return results;
  }

  async count(): Promise<number> {
    if (!this.kv || !this.kv.zcard) return 0;
    return this.kv.zcard(this.getIndexKey()) ?? 0;
  }

  async clear(): Promise<void> {
    if (!this.kv) throw new Error('KV vector store not initialized');
    const allKeys = await this.listAllKeys();
    await Promise.all(allKeys.map(key => this.kv!.del(key)));
  }

  async persist(): Promise<void> {
    // Vercel KV is already persistent
  }

  getConfig(): VectorStoreConfig | null {
    return this.config;
  }
}

class ChromaDBVectorStore implements VectorStore {
  private config: VectorStoreConfig | null = null;
  private baseUrl: string;
  private collectionId: string | null = null;

  constructor(baseUrl: string = 'http://localhost:8000') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async initialize(config: VectorStoreConfig): Promise<void> {
    this.config = config;
    await this.ensureCollection(config.collectionName);
  }

  private async ensureCollection(name: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/v1/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        metadata: { 'hnsw:space': this.config?.distanceMetric ?? 'cosine' },
        get_or_create: true,
      }),
    });
    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`ChromaDB collection error: ${response.status} - ${error}`);
    }
    const data = await response.json();
    this.collectionId = data.id;
  }

  private getCollectionUrl(): string {
    if (!this.collectionId) throw new Error('Collection not initialized');
    return `${this.baseUrl}/api/v1/collections/${this.collectionId}`;
  }

  async upsert(records: VectorRecord[]): Promise<void> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    
    const response = await fetch(`${this.getCollectionUrl()}/upsert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ids: records.map(r => r.id),
        embeddings: records.map(r => r.vector),
        documents: records.map(r => r.document),
        metadatas: records.map(r => r.metadata),
      }),
    });
    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`ChromaDB upsert error: ${response.status} - ${error}`);
    }
  }

  async search(queryVector: number[], options: SearchOptions): Promise<SearchResult[]> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    
    const where = options.filter ? this.buildWhereFilter(options.filter) : undefined;
    
    const response = await fetch(`${this.getCollectionUrl()}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query_embeddings: [queryVector],
        n_results: options.topK,
        where,
        include: ['documents', 'metadatas', 'distances', ...(options.includeVectors ? ['embeddings'] : [])],
      }),
    });
    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`ChromaDB query error: ${response.status} - ${error}`);
    }
    
    const data = await response.json();
    const results: SearchResult[] = [];
    
    if (data.ids?.[0]) {
      for (let i = 0; i < data.ids[0].length; i++) {
        const distance = data.distances[0][i];
        const score = this.config.distanceMetric === 'cosine' ? 1 - distance : 1 / (1 + distance);
        
        if (options.minScore && score < options.minScore) continue;
        
        results.push({
          id: data.ids[0][i],
          score,
          document: data.documents[0][i],
          metadata: data.metadatas[0][i] ?? {},
          vector: options.includeVectors ? data.embeddings[0][i] : undefined,
        });
      }
    }
    
    return results;
  }

  private buildWhereFilter(filter: Record<string, unknown>): Record<string, unknown> {
    const where: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(filter)) {
      where[key] = { '$eq': value };
    }
    return where;
  }

  async delete(ids: string[]): Promise<void> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    await fetch(`${this.getCollectionUrl()}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  }

  async deleteByFilter(filter: Record<string, unknown>): Promise<number> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    const where = this.buildWhereFilter(filter);
    const response = await fetch(`${this.getCollectionUrl()}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ where }),
    });
    if (!response.ok) return 0;
    const data = await response.json();
    return data.deleted_count ?? 0;
  }

  async get(id: string): Promise<VectorRecord | null> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    const response = await fetch(`${this.getCollectionUrl()}/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [id], include: ['embeddings', 'documents', 'metadatas'] }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.ids?.length) return null;
    return {
      id: data.ids[0],
      vector: data.embeddings[0],
      document: data.documents[0],
      metadata: data.metadatas[0] ?? {},
    };
  }

  async list(options: { limit?: number; offset?: number; filter?: Record<string, unknown> } = {}): Promise<VectorRecord[]> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    const where = options.filter ? this.buildWhereFilter(options.filter) : undefined;
    const response = await fetch(`${this.getCollectionUrl()}/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        limit: options.limit ?? 100,
        offset: options.offset ?? 0,
        where,
        include: ['embeddings', 'documents', 'metadatas'],
      }),
    });
    if (!response.ok) return [];
    const data = await response.json();
    const results: VectorRecord[] = [];
    if (data.ids) {
      for (let i = 0; i < data.ids.length; i++) {
        results.push({
          id: data.ids[i],
          vector: data.embeddings[i],
          document: data.documents[i],
          metadata: data.metadatas[i] ?? {},
        });
      }
    }
    return results;
  }

  async count(): Promise<number> {
    if (!this.config) throw new Error('ChromaDB vector store not initialized');
    const response = await fetch(`${this.getCollectionUrl()}/count`, { method: 'POST' });
    if (!response.ok) return 0;
    const data = await response.json();
    return data.count ?? 0;
  }

  async clear(): Promise<void> {
    if (!this.config || !this.collectionId) return;
    await fetch(`${this.baseUrl}/api/v1/collections/${this.collectionId}`, { method: 'DELETE' });
    this.collectionId = null;
  }

  async persist(): Promise<void> {
    // ChromaDB is persistent by default
  }

  getConfig(): VectorStoreConfig | null {
    return this.config;
  }
}

export type VectorStoreType = 'memory' | 'vercel-kv' | 'chromadb';

export interface VectorStoreFactoryOptions {
  type: VectorStoreType;
  config: VectorStoreConfig;
  chromadbUrl?: string;
}

export async function createVectorStore(options: VectorStoreFactoryOptions): Promise<VectorStore> {
  let store: VectorStore;
  
  switch (options.type) {
    case 'vercel-kv':
      store = new VercelKVVectorStore();
      break;
    case 'chromadb':
      store = new ChromaDBVectorStore(options.chromadbUrl);
      break;
    case 'memory':
    default:
      store = new InMemoryVectorStore();
      break;
  }
  
  await store.initialize(options.config);
  return store;
}

export { InMemoryVectorStore, VercelKVVectorStore, ChromaDBVectorStore };

export function chunksToVectorRecords(
  chunks: DocumentChunk[],
  collectionName: string
): VectorRecord[] {
  return chunks
    .filter(c => c.embedding && c.embedding.length > 0)
    .map(chunk => ({
      id: chunk.id,
      vector: chunk.embedding!,
      document: chunk.text,
      metadata: {
        collection: collectionName,
        source: chunk.metadata.source,
        sourceId: chunk.metadata.sourceId,
        chunkIndex: chunk.index,
        startChar: chunk.startChar,
        endChar: chunk.endChar,
        tokenCount: chunk.tokenCount,
        createdAt: chunk.metadata.createdAt?.toISOString() ?? Date.now(),
        tags: chunk.metadata.keywords?.join(',') ?? '',
        ...chunk.metadata,
      },
    }));
}

/**
 * Get vector store records with pagination
 */
export async function getVectorStoreRecords(
  store: VectorStore,
  limit: number = 100,
  offset: number = 0
): Promise<VectorRecord[]> {
  return store.list({ limit, offset });
}

/**
 * Get unique sources from vector store
 */
export async function getVectorStoreSources(
  store: VectorStore,
  limit: number = 10000
): Promise<string[]> {
  const records = await store.list({ limit });
  const sources = new Set<string>();
  for (const record of records) {
    if (record.metadata.source) {
      sources.add(record.metadata.source as string);
    }
  }
  return [...sources];
}