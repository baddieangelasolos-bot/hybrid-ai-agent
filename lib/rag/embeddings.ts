/**
 * Embedding generation for RAG using available free-tier models.
 * Supports Gemini (Google AI Studio) and Kilo Gateway for embeddings.
 */

import { MODEL_BY_KEY } from '@/lib/models';
import { safeFetch } from '@/lib/security';

const EMBEDDING_MODEL_KEYS = [
  'gemini:gemini-embedding-001',
  'kilo:nvidia/llama-nemotron-embed-vl-1b-v2:free',
  'kilo:baai/bge-m3:free',
];

interface EmbeddingProvider {
  name: string;
  generateEmbedding(text: string): Promise<number[]>;
  generateEmbeddings(texts: string[]): Promise<number[][]>;
  getDimension(): number;
  isAvailable(): boolean;
}

class GeminiEmbeddingProvider implements EmbeddingProvider {
  name = 'gemini';
  private apiKey: string;
  private modelId: string;
  private dimension = 768;

  constructor() {
    this.apiKey = process.env.GEMINI_API_KEY ?? '';
    this.modelId = 'gemini-embedding-001';
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async generateEmbedding(text: string): Promise<number[]> {
    if (!this.isAvailable()) throw new Error('Gemini API key not configured');
    const embeddings = await this.generateEmbeddings([text]);
    return embeddings[0];
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    if (!this.isAvailable()) throw new Error('Gemini API key not configured');
    
    const response = await safeFetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.modelId}:embedContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: texts.map(text => ({
            model: `models/${this.modelId}`,
            content: { parts: [{ text }] },
            taskType: 'RETRIEVAL_DOCUMENT',
          })),
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`Gemini embedding error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    return data.embeddings?.map((e: { values: number[] }) => e.values) ?? [];
  }

  getDimension(): number {
    return this.dimension;
  }
}

class KiloEmbeddingProvider implements EmbeddingProvider {
  name = 'kilo';
  private apiKey: string;
  private baseUrl: string;
  private modelId: string;
  private dimension = 1024;

  constructor() {
    this.apiKey = process.env.KILO_API_KEY ?? '';
    this.baseUrl = 'https://api.kilo.ai/v1';
    this.modelId = 'nvidia/llama-nemotron-embed-vl-1b-v2:free';
  }

  isAvailable(): boolean {
    return Boolean(this.apiKey);
  }

  async generateEmbedding(text: string): Promise<number[]> {
    if (!this.isAvailable()) throw new Error('Kilo API key not configured');
    const embeddings = await this.generateEmbeddings([text]);
    return embeddings[0];
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    if (!this.isAvailable()) throw new Error('Kilo API key not configured');
    
    const response = await safeFetch(`${this.baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.modelId,
        input: texts,
        encoding_format: 'float',
      }),
    });

    if (!response.ok) {
      const error = await response.text().catch(() => 'Unknown error');
      throw new Error(`Kilo embedding error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    return data.data?.map((d: { embedding: number[] }) => d.embedding) ?? [];
  }

  getDimension(): number {
    return this.dimension;
  }
}

class FallbackEmbeddingProvider implements EmbeddingProvider {
  name = 'fallback';
  private dimension = 384;

  isAvailable(): boolean {
    return true;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    return this.generateFallbackEmbedding(text);
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(t => this.generateFallbackEmbedding(t)));
  }

  getDimension(): number {
    return this.dimension;
  }

  private generateFallbackEmbedding(text: string): number[] {
    const embedding = new Float32Array(this.dimension);
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash) + text.charCodeAt(i);
      hash |= 0;
    }
    let seed = Math.abs(hash);
    for (let i = 0; i < this.dimension; i++) {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      embedding[i] = (seed / 4294967296) * 2 - 1;
    }
    let norm = 0;
    for (let i = 0; i < this.dimension; i++) {
      norm += embedding[i] * embedding[i];
    }
    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let i = 0; i < this.dimension; i++) {
        embedding[i] /= norm;
      }
    }
    return Array.from(embedding);
  }
}

class EmbeddingManager {
  private providers: EmbeddingProvider[] = [];
  private currentProvider: EmbeddingProvider | null = null;

  constructor() {
    this.providers = [
      new GeminiEmbeddingProvider(),
      new KiloEmbeddingProvider(),
      new FallbackEmbeddingProvider(),
    ];
    this.selectProvider();
  }

  private selectProvider(): void {
    for (const provider of this.providers) {
      if (provider.isAvailable()) {
        this.currentProvider = provider;
        console.log(`[embeddings] Using provider: ${provider.name} (dim: ${provider.getDimension()})`);
        return;
      }
    }
    this.currentProvider = new FallbackEmbeddingProvider();
    console.log('[embeddings] No API keys configured, using fallback embeddings');
  }

  getProvider(): EmbeddingProvider {
    if (!this.currentProvider) this.selectProvider();
    return this.currentProvider!;
  }

  getDimension(): number {
    return this.getProvider().getDimension();
  }

  async generateEmbedding(text: string): Promise<number[]> {
    return this.getProvider().generateEmbedding(text);
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    return this.getProvider().generateEmbeddings(texts);
  }
}

let embeddingManager: EmbeddingManager | null = null;

function getEmbeddingManager(): EmbeddingManager {
  if (!embeddingManager) embeddingManager = new EmbeddingManager();
  return embeddingManager;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  return getEmbeddingManager().generateEmbedding(text);
}

export async function embedChunks(chunks: string[]): Promise<number[][]> {
  return getEmbeddingManager().generateEmbeddings(chunks);
}

export function getEmbeddingDimension(): number {
  return getEmbeddingManager().getDimension();
}

export function getEmbeddingProviderName(): string {
  return getEmbeddingManager().getProvider().name;
}

/**
 * Calculate cosine similarity between two vectors
 */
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