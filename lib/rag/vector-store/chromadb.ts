import type { VectorStore, VectorStoreConfig, VectorRecord, SearchOptions, SearchResult } from './types';

export class ChromaDBVectorStore implements VectorStore {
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