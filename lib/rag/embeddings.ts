/**
 * Embedding generation for RAG using available models.
 * Supports multiple providers for generating embeddings.
 */

import { MODEL_BY_KEY } from '@/lib/models';

const EMBEDDING_MODEL_KEYS = [
  'gemini-embedding-001',
  'text-embedding-3-small',
  'text-embedding-3-large',
];

function getEmbeddingModelKey(): string {
  for (const key of EMBEDDING_MODEL_KEYS) {
    if (MODEL_BY_KEY[key]) return key;
  }
  // Fallback to first available model that supports embeddings
  return Object.keys(MODEL_BY_KEY).find(k => k.includes('embedding')) || Object.keys(MODEL_BY_KEY)[0];
}

export async function generateEmbedding(text: string): Promise<number[]> {
  // For now, use deterministic fallback embedding
  // TODO: Integrate with actual embedding models when available
  return generateFallbackEmbedding(text);
}

function generateFallbackEmbedding(text: string): number[] {
  const dim = 384; // Standard embedding dimension
  const embedding = new Float32Array(dim);
  
  // Simple hash-based embedding (deterministic, not semantic)
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) - hash) + text.charCodeAt(i);
    hash |= 0;
  }
  
  // Use hash to seed a pseudo-random generator for the embedding
  let seed = Math.abs(hash);
  for (let i = 0; i < dim; i++) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    embedding[i] = (seed / 4294967296) * 2 - 1; // Normalize to [-1, 1]
  }
  
  // Normalize
  let norm = 0;
  for (let i = 0; i < dim; i++) {
    norm += embedding[i] * embedding[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dim; i++) {
      embedding[i] /= norm;
    }
  }
  
  return Array.from(embedding);
}

export async function embedChunks(chunks: string[]): Promise<number[][]> {
  return Promise.all(chunks.map(generateEmbedding));
}