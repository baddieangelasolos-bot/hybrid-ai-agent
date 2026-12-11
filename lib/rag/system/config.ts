export interface NvidiaRagConfig {
  enabled: boolean;
  serverUrl: string;
  defaultCollection?: string;
  defaultModel?: string;
  defaultEmbeddingModel?: string;
  defaultRerankerModel?: string;
  defaultVlmModel?: string;
  defaultLlmEndpoint?: string;
  defaultEmbeddingEndpoint?: string;
  defaultRerankerEndpoint?: string;
  defaultVlmEndpoint?: string;
  defaultVdbEndpoint?: string;
}

export const DEFAULT_NATIVE_CONFIG: NvidiaRagConfig = {
  enabled: false,
  serverUrl: process.env.NVIDIA_RAG_SERVER_URL ?? 'http://localhost:8081',
  defaultCollection: 'multimodal_data',
  defaultModel: 'nvidia/nemotron-3-super-120b-a12b',
  defaultEmbeddingModel: 'nvidia/llama-nemotron-embed-vl-1b-v2',
  defaultRerankerModel: 'nvidia/llama-nemotron-rerank-1b-v2',
  defaultVlmModel: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  defaultLlmEndpoint: process.env.NVIDIA_LLM_ENDPOINT ?? '',
  defaultEmbeddingEndpoint: process.env.NVIDIA_EMBEDDING_ENDPOINT ?? 'https://integrate.api.nvidia.com/v1',
  defaultRerankerEndpoint: process.env.NVIDIA_RERANKER_ENDPOINT ?? '',
  defaultVlmEndpoint: process.env.NVIDIA_VLM_ENDPOINT ?? 'https://integrate.api.nvidia.com/v1',
  defaultVdbEndpoint: process.env.NVIDIA_VDB_ENDPOINT ?? 'http://elasticsearch:9200',
};