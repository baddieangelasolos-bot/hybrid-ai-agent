export interface OllamaConfig {
  baseUrl: string;
  timeout?: number;
}

export interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details?: OllamaModelDetails;
}

export interface OllamaModelDetails {
  parent_model?: string;
  format?: string;
  family?: string;
  families?: string[];
  parameter_size?: string;
  quantization_level?: string;
}

export interface OllamaTagResponse {
  models: OllamaModel[];
}

export interface OllamaGenerateRequest {
  model: string;
  prompt: string;
  system?: string;
  template?: string;
  context?: number[];
  stream?: boolean;
  raw?: boolean;
  format?: string;
  options?: OllamaOptions;
  keep_alive?: string | number;
}

export interface OllamaGenerateResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
  context?: number[];
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[];
  tool_calls?: OllamaToolCall[];
  tool_call_id?: string;
}

export interface OllamaToolCall {
  function: {
    name: string;
    arguments: Record<string, unknown>;
  };
}

export interface OllamaChatRequest {
  model: string;
  messages: OllamaChatMessage[];
  format?: string;
  options?: OllamaOptions;
  stream?: boolean;
  keep_alive?: string | number;
  tools?: OllamaTool[];
}

export interface OllamaTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OllamaChatResponse {
  model: string;
  created_at: string;
  message: OllamaChatMessage;
  done: boolean;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface OllamaOptions {
  num_ctx?: number;
  num_predict?: number;
  temperature?: number;
  top_p?: number;
  top_k?: number;
  repeat_penalty?: number;
  seed?: number;
  stop?: string[];
  num_gpu?: number;
  num_thread?: number;
  main_gpu?: number;
  low_vram?: boolean;
  f16_kv?: boolean;
  logits_all?: boolean;
  vocab_only?: boolean;
  use_mmap?: boolean;
  use_mlock?: boolean;
  numa?: boolean;
}

export interface OllamaEmbedRequest {
  model: string;
  input: string | string[];
  options?: OllamaOptions;
}

export interface OllamaEmbedResponse {
  embeddings: number[][];
}

export interface OllamaPullRequest {
  name: string;
  stream?: boolean;
  insecure?: boolean;
}

export interface OllamaPullResponse {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
}

export interface OllamaDeleteRequest {
  name: string;
}

export interface OllamaShowRequest {
  name: string;
}

export interface OllamaShowResponse {
  modelfile: string;
  parameters: string;
  template: string;
  details: OllamaModelDetails;
  model_info: Record<string, unknown>;
}

export interface LocalModel {
  id: string;
  name: string;
  provider: 'ollama';
  url: string;
  context: number;
  capabilities: ('chat' | 'code' | 'vision' | 'embedding')[];
  status: 'available' | 'unavailable' | 'unknown' | 'pulling';
  lastCheckedAt?: number;
  size?: number;
  parameterSize?: string;
  quantizationLevel?: string;
}

export interface LocalBrainConfig {
  enabled: boolean;
  baseUrl: string;
  defaultModel?: string;
  autoFallback: boolean;
  preferLocal: boolean;
  healthCheckInterval: number;
}

export const DEFAULT_LOCAL_BRAIN_CONFIG: LocalBrainConfig = {
  enabled: false,
  baseUrl: 'http://127.0.0.1:11434',
  defaultModel: undefined,
  autoFallback: true,
  preferLocal: true,
  healthCheckInterval: 30000,
};

export type LocalProvider = 'ollama';

export interface ModelPullProgress {
  model: string;
  status: string;
  completed?: number;
  total?: number;
  digest?: string;
}

export interface HealthCheckResult {
  available: boolean;
  latency?: number;
  modelCount: number;
  error?: string;
  checkedAt: number;
}