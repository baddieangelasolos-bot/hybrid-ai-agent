import type { VectorStore, VectorStoreConfig, VectorRecord, SearchOptions, SearchResult } from './types';
import { cosineSimilarity, euclideanDistance, dotProduct } from './utils';

export class VercelKVVectorStore implements VectorStore {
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