import { getStorageAdapter, type StorageAdapter } from '@/lib/storage-adapter';
import type { VectorStore, VectorStoreConfig, VectorRecord, SearchOptions, SearchResult } from './types';
import { cosineSimilarity, euclideanDistance, dotProduct } from './utils';

export class InMemoryVectorStore implements VectorStore {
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