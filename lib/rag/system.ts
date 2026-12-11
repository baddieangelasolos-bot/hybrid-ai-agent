/**
 * RAG (Retrieval-Augmented Generation) system with NVIDIA RAG server integration.
 * Supports both local zero-cost RAG and advanced NVIDIA RAG features via proxy.
 * 
 * This file provides backward compatibility with the original API.
 * New code should import from './system' (the index.ts) instead.
 */

export {
  RagSystem,
  ragSystem,
  RagStore,
  NvidiaRagClient,
  DEFAULT_NATIVE_CONFIG,
  addChunk,
  addChunks,
  getChunk,
  removeChunk,
  removeSource,
  setEmbedding,
  getStats,
  clear,
  listChunks,
  search,
  keywordSearch,
  generate,
  streamPrompt,
  prompt,
  cosineSimilarity,
} from './system/index';

export type {
  RagChunk,
  RagSearchResult,
  RagGenerateOptions,
  RagGenerateResult,
  StreamingCallbacks,
  NvidiaRagConfig,
  ChainResponse,
  Citations,
  Metrics,
  SourceResult,
} from './system/index';