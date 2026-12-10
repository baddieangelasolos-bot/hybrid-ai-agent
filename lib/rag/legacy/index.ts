/**
 * Legacy RAG System - DEPRECATED
 * 
 * This is the original RAG implementation kept for backward compatibility
 * with existing API routes (app/api/rag/route.ts, app/api/rag/search/route.ts).
 * 
 * New code should use the Native RAG System from lib/rag/index.ts which provides:
 * - Hybrid search (dense + sparse + keyword)
 * - Cross-encoder reranking
 * - Agentic RAG with query planning
 * - Multiple vector store backends
 * - Better performance and features
 */

export * from './types';
export * from './store';
export * from './search';
export * from './ingestion';
export * from './nvidia-client';
export * from './rag-system';

export { ragSystem } from './rag-system';
export type { 
  RagChunk, 
  RagSearchResult, 
  RagGenerateOptions, 
  RagGenerateResult, 
  StreamingCallbacks,
  NvidiaRagConfig,
  ChainResponse 
} from './types';