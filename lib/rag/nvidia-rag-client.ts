/**
 * NVIDIA RAG Client
 * TypeScript client for the NVIDIA RAG FastAPI server.
 * Proxies requests to the Python RAG server with SSE streaming support.
 */

import { safeFetch } from '@/lib/security';

export interface NvidiaRagConfig {
  baseUrl: string;
  timeout?: number;
}

export interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }>;
  reasoning_content?: string | null;
}

export interface PromptRequest {
  messages: Message[];
  use_knowledge_base?: boolean;
  temperature?: number | null;
  top_p?: number | null;
  min_tokens?: number;
  ignore_eos?: boolean;
  max_tokens?: number;
  min_thinking_tokens?: number;
  max_thinking_tokens?: number;
  reranker_top_k?: number;
  vdb_top_k?: number;
  vdb_endpoint?: string;
  collection_names?: string[];
  enable_query_rewriting?: boolean;
  enable_reranker?: boolean;
  enable_guardrails?: boolean;
  enable_citations?: boolean;
  enable_vlm_inference?: boolean;
  enable_filter_generator?: boolean;
  model?: string;
  llm_endpoint?: string;
  embedding_model?: string;
  embedding_endpoint?: string | null;
  reranker_model?: string;
  reranker_endpoint?: string | null;
  vlm_model?: string;
  vlm_endpoint?: string | null;
  vlm_temperature?: number;
  vlm_top_p?: number;
  vlm_max_tokens?: number;
  vlm_max_total_images?: number;
  stop?: string[];
  filter_expr?: string | Record<string, unknown>[];
  confidence_threshold?: number;
  agentic?: boolean | null;
  enable_streaming?: boolean;
}

export interface DocumentSearchRequest {
  query: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } }>;
  reranker_top_k?: number;
  vdb_top_k?: number;
  vdb_endpoint?: string;
  collection_names?: string[];
  messages?: Message[];
  enable_query_rewriting?: boolean;
  enable_reranker?: boolean;
  enable_filter_generator?: boolean;
  embedding_model?: string;
  embedding_endpoint?: string;
  reranker_model?: string;
  reranker_endpoint?: string | null;
  filter_expr?: string | Record<string, unknown>[];
  confidence_threshold?: number;
  enable_citations?: boolean;
}

export interface SourceResult {
  score?: number;
  content: string;
  document_name: string;
  type: string;
  metadata?: Record<string, unknown>;
}

export interface Citations {
  total_results: number;
  results: SourceResult[];
}

export interface Metrics {
  rag_ttft_ms?: number | null;
  llm_ttft_ms?: number | null;
  context_reranker_time_ms?: number | null;
  retrieval_time_ms?: number | null;
  llm_generation_time_ms?: number | null;
}

export interface ChainResponseChoice {
  index: number;
  message: Message;
  delta: Message;
  finish_reason?: string | null;
}

export interface ChainResponse {
  id: string;
  choices: ChainResponseChoice[];
  model: string;
  object: string;
  created: number;
  usage?: {
    total_tokens: number;
    prompt_tokens: number;
    completion_tokens: number;
  } | null;
  citations?: Citations | null;
  metrics?: Metrics | null;
  event_type?: string | null;
  stage?: string | null;
}

export interface SummaryResponse {
  collection_name: string;
  file_name: string;
  summary: string;
  status: 'pending' | 'completed' | 'failed';
}

export interface ConfigurationResponse {
  rag_configuration: Record<string, unknown>;
  feature_toggles: Record<string, boolean>;
  models: Record<string, string>;
  endpoints: Record<string, string>;
}

export interface RAGHealthResponse {
  message: string;
  databases: Array<{
    service: string;
    url: string;
    status: string;
    latency_ms: number;
    error?: string | null;
    collections?: number | null;
  }>;
  object_storage: Array<{
    service: string;
    url: string;
    status: string;
    latency_ms: number;
    error?: string | null;
  }>;
  nim: Array<{
    service: string;
    url: string;
    status: string;
    latency_ms: number;
    error?: string | null;
    model?: string | null;
    message?: string | null;
    http_status?: number | null;
  }>;
}

export interface StreamingChunk {
  id: string;
  choices: Array<{
    index: number;
    delta: { content: string; reasoning_content?: string };
    finish_reason?: string | null;
  }>;
  model: string;
  object: string;
  created: number;
  citations?: Citations;
  metrics?: Metrics;
  event_type?: string;
  stage?: string;
}

export class NvidiaRagClient {
  private baseUrl: string;
  private timeout: number;

  constructor(config: NvidiaRagConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.timeout = config.timeout ?? 120000;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await safeFetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...options.headers,
        },
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`NVIDIA RAG API error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      return await response.json() as T;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async *streamRequest(path: string, body: PromptRequest): AsyncGenerator<StreamingChunk, void, unknown> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await safeFetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`NVIDIA RAG API error: ${response.status} ${response.statusText} - ${errorText}`);
      }

      if (!response.body) {
        throw new Error('Response body is null');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data: ')) continue;

            const jsonStr = trimmed.slice(6).trim();
            if (jsonStr === '[DONE]' || jsonStr === '') continue;

            try {
              const chunk = JSON.parse(jsonStr) as StreamingChunk;
              yield chunk;
            } catch {
              // Skip malformed JSON chunks
            }
          }
        }

        // Process remaining buffer
        if (buffer.trim().startsWith('data: ')) {
          const jsonStr = buffer.trim().slice(6).trim();
          if (jsonStr && jsonStr !== '[DONE]') {
            try {
              const chunk = JSON.parse(jsonStr) as StreamingChunk;
              yield chunk;
            } catch {
              // Skip malformed JSON
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async generate(request: PromptRequest): Promise<ChainResponse> {
    return this.request<ChainResponse>('/v1/generate', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async *generateStream(request: PromptRequest): AsyncGenerator<StreamingChunk, void, unknown> {
    yield* this.streamRequest('/v1/generate', request);
  }

  async chatCompletions(request: PromptRequest): Promise<ChainResponse> {
    return this.request<ChainResponse>('/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async *chatCompletionsStream(request: PromptRequest): AsyncGenerator<StreamingChunk, void, unknown> {
    yield* this.streamRequest('/v1/chat/completions', request);
  }

  async search(request: DocumentSearchRequest): Promise<Citations> {
    return this.request<Citations>('/v1/search', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async getSummary(
    collectionName: string,
    fileName: string,
    blocking = false,
    timeout = 300
  ): Promise<SummaryResponse> {
    const params = new URLSearchParams({
      collection_name: collectionName,
      file_name: fileName,
      blocking: String(blocking),
      timeout: String(timeout),
    });
    return this.request<SummaryResponse>(`/v1/summary?${params.toString()}`);
  }

  async getConfiguration(): Promise<ConfigurationResponse> {
    return this.request<ConfigurationResponse>('/v1/configuration');
  }

  async healthCheck(checkDependencies = false): Promise<RAGHealthResponse> {
    const params = checkDependencies ? '?check_dependencies=true' : '';
    return this.request<RAGHealthResponse>(`/v1/health${params}`);
  }

  async getMetrics(): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>('/v1/metrics');
  }
}

export function createNvidiaRagClient(): NvidiaRagClient {
  const baseUrl = process.env.NVIDIA_RAG_SERVER_URL ?? 'http://localhost:8081';
  const timeout = parseInt(process.env.NVIDIA_RAG_TIMEOUT ?? '120000', 10);
  return new NvidiaRagClient({ baseUrl, timeout });
}

export const nvidiaRagClient = createNvidiaRagClient();