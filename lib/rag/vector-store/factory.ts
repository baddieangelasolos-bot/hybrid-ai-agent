import type { VectorStore, VectorStoreFactoryOptions, VectorStoreType, VectorStoreConfig } from './types';
import { InMemoryVectorStore } from './memory';
import { VercelKVVectorStore } from './vercel-kv';
import { ChromaDBVectorStore } from './chromadb';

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