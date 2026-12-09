/**
 * Hybrid retrieval for RAG system.
 * Combines dense (cosine similarity), sparse (BM25), and keyword search.
 * Configurable weights for each retrieval method.
 */

import { generateEmbedding, getEmbeddingDimension } from './embeddings';
import { VectorStore, SearchOptions, SearchResult, createVectorStore, VectorStoreConfig } from './vector-store';
import type { DocumentChunk } from './ingestion';

interface RetrievalConfig {
  denseWeight: number;
  sparseWeight: number;
  keywordWeight: number;
  topK: number;
  minScore: number;
  enableDense: boolean;
  enableSparse: boolean;
  enableKeyword: boolean;
  fusionMethod: 'rrf' | 'weighted' | 'max';
  rrfK: number;
}

interface RetrievalResult {
  id: string;
  document: string;
  metadata: Record<string, unknown>;
  score: number;
  denseScore?: number;
  sparseScore?: number;
  keywordScore?: number;
  vector?: number[];
}

interface RetrievalContext {
  query: string;
  queryEmbedding?: number[];
  filters?: Record<string, unknown>;
  collections?: string[];
}

const DEFAULT_CONFIG: RetrievalConfig = {
  denseWeight: 0.5,
  sparseWeight: 0.3,
  keywordWeight: 0.2,
  topK: 10,
  minScore: 0.0,
  enableDense: true,
  enableSparse: true,
  enableKeyword: true,
  fusionMethod: 'rrf',
  rrfK: 60,
};

class BM25Index {
  private documents: Map<string, { text: string; tokens: string[]; length: number }> = new Map();
  private termFreq: Map<string, Map<string, number>> = new Map();
  private docFreq: Map<string, number> = new Map();
  private totalDocs = 0;
  private avgDocLength = 0;
  private k1 = 1.2;
  private b = 0.75;

  addDocument(id: string, text: string): void {
    const tokens = this.tokenize(text);
    const length = tokens.length;
    
    this.documents.set(id, { text, tokens, length });
    this.totalDocs++;
    this.avgDocLength = (this.avgDocLength * (this.totalDocs - 1) + length) / this.totalDocs;
    
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    this.termFreq.set(id, tf);
    
    for (const token of new Set(tokens)) {
      this.docFreq.set(token, (this.docFreq.get(token) ?? 0) + 1);
    }
  }

  removeDocument(id: string): void {
    const doc = this.documents.get(id);
    if (!doc) return;
    
    const tf = this.termFreq.get(id);
    if (tf) {
      for (const token of tf.keys()) {
        const df = this.docFreq.get(token) ?? 1;
        if (df <= 1) this.docFreq.delete(token);
        else this.docFreq.set(token, df - 1);
      }
    }
    
    this.documents.delete(id);
    this.termFreq.delete(id);
    this.totalDocs--;
    
    if (this.totalDocs > 0) {
      let totalLength = 0;
      for (const d of this.documents.values()) totalLength += d.length;
      this.avgDocLength = totalLength / this.totalDocs;
    } else {
      this.avgDocLength = 0;
    }
  }

  clear(): void {
    this.documents.clear();
    this.termFreq.clear();
    this.docFreq.clear();
    this.totalDocs = 0;
    this.avgDocLength = 0;
  }

  search(query: string, topK: number = 10): Array<{ id: string; score: number }> {
    const queryTokens = this.tokenize(query);
    if (queryTokens.length === 0) return [];
    
    const scores = new Map<string, number>();
    
    for (const [docId, doc] of this.documents.entries()) {
      let score = 0;
      const tf = this.termFreq.get(docId);
      if (!tf) continue;
      
      for (const token of queryTokens) {
        const termFreq = tf.get(token) ?? 0;
        if (termFreq === 0) continue;
        
        const docFreq = this.docFreq.get(token) ?? 1;
        const idf = Math.log((this.totalDocs - docFreq + 0.5) / (docFreq + 0.5) + 1);
        
        const numerator = termFreq * (this.k1 + 1);
        const denominator = termFreq + this.k1 * (1 - this.b + this.b * (doc.length / this.avgDocLength));
        
        score += idf * (numerator / denominator);
      }
      
      if (score > 0) scores.set(docId, score);
    }
    
    return [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, topK)
      .map(([id, score]) => ({ id, score }));
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length > 1 && t.length < 50);
  }

  getStats(): { totalDocs: number; avgDocLength: number; vocabSize: number } {
    return {
      totalDocs: this.totalDocs,
      avgDocLength: this.avgDocLength,
      vocabSize: this.docFreq.size,
    };
  }
}

class HybridRetriever {
  private vectorStore: VectorStore | null = null;
  private bm25Index: BM25Index = new BM25Index();
  private config: RetrievalConfig = DEFAULT_CONFIG;
  private initialized = false;

  async initialize(
    vectorStore: VectorStore,
    config: Partial<RetrievalConfig> = {}
  ): Promise<void> {
    this.vectorStore = vectorStore;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.initialized = true;
  }

  async addChunks(chunks: DocumentChunk[]): Promise<void> {
    if (!this.vectorStore) throw new Error('Retriever not initialized');
    
    for (const chunk of chunks) {
      this.bm25Index.addDocument(chunk.id, chunk.text);
    }
    
    const records = chunks
      .filter(c => c.embedding && c.embedding.length > 0)
      .map(chunk => ({
        id: chunk.id,
        vector: chunk.embedding!,
        document: chunk.text,
        metadata: {
          source: chunk.metadata.source,
          sourceId: chunk.metadata.sourceId,
          chunkIndex: chunk.index,
          startChar: chunk.startChar,
          endChar: chunk.endChar,
          tokenCount: chunk.tokenCount,
          createdAt: chunk.metadata.createdAt?.toISOString() ?? Date.now(),
          keywords: chunk.metadata.keywords?.join(',') ?? '',
          ...chunk.metadata,
        },
      }));
    
    if (records.length > 0) {
      await this.vectorStore.upsert(records);
    }
  }

  async removeChunks(ids: string[]): Promise<void> {
    if (!this.vectorStore) throw new Error('Retriever not initialized');
    
    for (const id of ids) {
      this.bm25Index.removeDocument(id);
    }
    
    await this.vectorStore.delete(ids);
  }

  async search(context: RetrievalContext): Promise<RetrievalResult[]> {
    if (!this.vectorStore || !this.initialized) throw new Error('Retriever not initialized');
    
    const { query, queryEmbedding, filters, collections } = context;
    const searchFilters = { ...filters };
    if (collections && collections.length > 0) {
      searchFilters.collection = { '$in': collections };
    }
    
    const searchOptions: SearchOptions = {
      topK: this.config.topK * 3,
      filter: searchFilters,
      minScore: this.config.minScore,
      includeVectors: false,
    };
    
    const [denseResults, sparseResults, keywordResults] = await Promise.all([
      this.config.enableDense && queryEmbedding
        ? this.vectorStore.search(queryEmbedding, searchOptions)
        : Promise.resolve([] as SearchResult[]),
      this.config.enableSparse
        ? this.bm25Search(query, searchOptions)
        : Promise.resolve([] as SearchResult[]),
      this.config.enableKeyword
        ? this.keywordSearch(query, searchOptions)
        : Promise.resolve([] as SearchResult[]),
    ]);
    
    return this.fuseResults(denseResults, sparseResults, keywordResults, query);
  }

  private async bm25Search(query: string, options: SearchOptions): Promise<SearchResult[]> {
    const bm25Results = this.bm25Index.search(query, options.topK);
    const results: SearchResult[] = [];
    
    for (const { id, score } of bm25Results) {
      if (this.vectorStore) {
        const record = await this.vectorStore.get(id);
        if (record) {
          results.push({
            id: record.id,
            score,
            document: record.document,
            metadata: record.metadata,
          });
        }
      }
    }
    
    return results;
  }

  private async keywordSearch(query: string, options: SearchOptions): Promise<SearchResult[]> {
    if (!this.vectorStore) return [];
    
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const allRecords = await this.vectorStore.list({ limit: 10000, filter: options.filter });
    
    const results: SearchResult[] = [];
    for (const record of allRecords) {
      const text = record.document.toLowerCase();
      let score = 0;
      for (const term of terms) {
        const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
        const matches = text.match(regex);
        if (matches) score += matches.length;
      }
      if (score > 0) {
        results.push({
          id: record.id,
          score: score / terms.length,
          document: record.document,
          metadata: record.metadata,
        });
      }
    }
    
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, options.topK);
  }

  private fuseResults(
    dense: SearchResult[],
    sparse: SearchResult[],
    keyword: SearchResult[],
    query: string
  ): RetrievalResult[] {
    const allResults = new Map<string, RetrievalResult>();
    
    const addResults = (results: SearchResult[], type: 'dense' | 'sparse' | 'keyword', weight: number) => {
      for (let i = 0; i < results.length; i++) {
        const r = results[i];
        const existing = allResults.get(r.id);
        const rankScore = 1 / (this.config.rrfK + i + 1);
        const weightedScore = r.score * weight;
        
        if (existing) {
          switch (this.config.fusionMethod) {
            case 'rrf':
              existing.score += rankScore;
              break;
            case 'weighted':
              existing.score += weightedScore;
              break;
            case 'max':
              existing.score = Math.max(existing.score, weightedScore);
              break;
          }
          if (type === 'dense') existing.denseScore = r.score;
          if (type === 'sparse') existing.sparseScore = r.score;
          if (type === 'keyword') existing.keywordScore = r.score;
        } else {
          const initialScore = this.config.fusionMethod === 'rrf' ? rankScore : weightedScore;
          allResults.set(r.id, {
            id: r.id,
            document: r.document,
            metadata: r.metadata,
            score: initialScore,
            denseScore: type === 'dense' ? r.score : undefined,
            sparseScore: type === 'sparse' ? r.score : undefined,
            keywordScore: type === 'keyword' ? r.score : undefined,
            vector: r.vector,
          });
        }
      }
    };
    
    if (this.config.enableDense) addResults(dense, 'dense', this.config.denseWeight);
    if (this.config.enableSparse) addResults(sparse, 'sparse', this.config.sparseWeight);
    if (this.config.enableKeyword) addResults(keyword, 'keyword', this.config.keywordWeight);
    
    const fused = [...allResults.values()]
      .filter(r => r.score >= this.config.minScore)
      .sort((a, b) => b.score - a.score)
      .slice(0, this.config.topK);
    
    return fused;
  }

  async searchWithEmbedding(query: string, filters?: Record<string, unknown>): Promise<RetrievalResult[]> {
    const queryEmbedding = await generateEmbedding(query);
    return this.search({ query, queryEmbedding, filters });
  }

  getConfig(): RetrievalConfig {
    return { ...this.config };
  }

  updateConfig(config: Partial<RetrievalConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getBM25Stats() {
    return this.bm25Index.getStats();
  }
}

let defaultRetriever: HybridRetriever | null = null;

async function getDefaultRetriever(): Promise<HybridRetriever> {
  if (!defaultRetriever) {
    defaultRetriever = new HybridRetriever();
    const dimension = getEmbeddingDimension();
    const vectorStore = await createVectorStore({
      type: 'memory',
      config: {
        collectionName: 'default',
        dimension,
        distanceMetric: 'cosine',
      },
    });
    await defaultRetriever.initialize(vectorStore);
  }
  return defaultRetriever;
}

function createRetriever(config?: Partial<RetrievalConfig>): HybridRetriever {
  return new HybridRetriever();
}

export { HybridRetriever, BM25Index, getDefaultRetriever, createRetriever };
export type { RetrievalConfig, RetrievalResult, RetrievalContext };