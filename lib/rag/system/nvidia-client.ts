import { NvidiaRagClient as BaseNvidiaRagClient } from '../nvidia-rag-client';
import type { NvidiaRagConfig } from './config';

export class NvidiaRagClient {
  private client: BaseNvidiaRagClient | null = null;
  private config: NvidiaRagConfig;

  constructor(config: NvidiaRagConfig) {
    this.config = config;
    this.initClient();
  }

  private initClient(): void {
    if (this.config.enabled) {
      this.client = new BaseNvidiaRagClient({
        baseUrl: this.config.serverUrl,
        timeout: parseInt(process.env.NVIDIA_RAG_TIMEOUT ?? '120000', 10),
      });
    }
  }

  updateConfig(config: Partial<NvidiaRagConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.serverUrl || config.enabled) {
      this.initClient();
    }
  }

  getClient(): BaseNvidiaRagClient | null {
    return this.client;
  }

  isEnabled(): boolean {
    return this.config.enabled && this.client !== null;
  }

  getConfig(): NvidiaRagConfig {
    return { ...this.config };
  }

  getBaseUrl(): string {
    return this.config.serverUrl;
  }

  getDefaultCollection(): string {
    return this.config.defaultCollection ?? 'multimodal_data';
  }

  getDefaultModel(): string {
    return this.config.defaultModel ?? 'nvidia/nemotron-3-super-120b-a12b';
  }

  getDefaultEmbeddingModel(): string {
    return this.config.defaultEmbeddingModel ?? 'nvidia/llama-nemotron-embed-vl-1b-v2';
  }

  getDefaultRerankerModel(): string {
    return this.config.defaultRerankerModel ?? 'nvidia/llama-nemotron-rerank-1b-v2';
  }

  getDefaultVlmModel(): string {
    return this.config.defaultVlmModel ?? 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
  }

  getDefaultLlmEndpoint(): string {
    return this.config.defaultLlmEndpoint ?? '';
  }

  getDefaultEmbeddingEndpoint(): string {
    return this.config.defaultEmbeddingEndpoint ?? 'https://integrate.api.nvidia.com/v1';
  }

  getDefaultRerankerEndpoint(): string {
    return this.config.defaultRerankerEndpoint ?? '';
  }

  getDefaultVlmEndpoint(): string {
    return this.config.defaultVlmEndpoint ?? 'https://integrate.api.nvidia.com/v1';
  }

  getDefaultVdbEndpoint(): string {
    return this.config.defaultVdbEndpoint ?? 'http://elasticsearch:9200';
  }
}

export { BaseNvidiaRagClient };
export type {
  PromptRequest,
  DocumentSearchRequest,
  ChainResponse,
  Citations,
  Metrics,
  SourceResult,
  SummaryResponse,
  ConfigurationResponse,
  RAGHealthResponse,
} from '../nvidia-rag-client';