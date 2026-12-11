import type { DocumentChunk } from '../ingestion';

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

export type VectorStoreType = 'memory' | 'vercel-kv' | 'chromadb';

export interface VectorStoreFactoryOptions {
  type: VectorStoreType;
  config: VectorStoreConfig;
  chromadbUrl?: string;
}