import type {
  OllamaConfig,
  OllamaModel,
  OllamaTagResponse,
  OllamaGenerateRequest,
  OllamaGenerateResponse,
  OllamaChatRequest,
  OllamaChatResponse,
  OllamaChatMessage,
  OllamaEmbedRequest,
  OllamaEmbedResponse,
  OllamaPullRequest,
  OllamaPullResponse,
  OllamaDeleteRequest,
  OllamaShowRequest,
  OllamaShowResponse,
  OllamaOptions,
  ModelPullProgress,
  HealthCheckResult,
} from './types';

export class OllamaClient {
  private baseUrl: string;
  private timeout: number;

  constructor(config: OllamaConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.timeout = config.timeout ?? 120000;
  }

  private async fetch<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Ollama API error (${response.status}): ${errorText}`);
      }

      return response.json() as Promise<T>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Ollama request timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async fetchStream<T>(
    endpoint: string,
    body: unknown,
    onProgress?: (data: T) => void
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Ollama API error (${response.status}): ${errorText}`);
      }

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.trim()) {
            try {
              const data = JSON.parse(line) as T;
              if (onProgress) onProgress(data);
            } catch {
              // Ignore parse errors for incomplete lines
            }
          }
        }
      }

      if (buffer.trim()) {
        try {
          const data = JSON.parse(buffer) as T;
          if (onProgress) onProgress(data);
        } catch {
          // Ignore
        }
      }

      return {} as T;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Ollama request timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      const tags = await this.listModels();
      return {
        available: true,
        latency: Date.now() - start,
        modelCount: tags.length,
        checkedAt: Date.now(),
      };
    } catch (error) {
      return {
        available: false,
        latency: Date.now() - start,
        modelCount: 0,
        error: error instanceof Error ? error.message : 'Unknown error',
        checkedAt: Date.now(),
      };
    }
  }

  async listModels(): Promise<OllamaModel[]> {
    const response = await this.fetch<OllamaTagResponse>('/api/tags');
    return response.models ?? [];
  }

  async showModel(name: string): Promise<OllamaShowResponse> {
    return this.fetch<OllamaShowResponse>('/api/show', {
      method: 'POST',
      body: JSON.stringify({ name } as OllamaShowRequest),
    });
  }

  async pullModel(
    name: string,
    onProgress?: (progress: ModelPullProgress) => void
  ): Promise<void> {
    await this.fetchStream<OllamaPullResponse>(
      '/api/pull',
      { name, stream: true } as OllamaPullRequest,
      (data) => {
        if (onProgress) {
          onProgress({
            model: name,
            status: data.status,
            completed: data.completed,
            total: data.total,
            digest: data.digest,
          });
        }
      }
    );
  }

  async deleteModel(name: string): Promise<void> {
    await this.fetch('/api/delete', {
      method: 'DELETE',
      body: JSON.stringify({ name } as OllamaDeleteRequest),
    });
  }

  async generate(request: OllamaGenerateRequest): Promise<OllamaGenerateResponse> {
    return this.fetch<OllamaGenerateResponse>('/api/generate', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async *generateStream(request: OllamaGenerateRequest): AsyncGenerator<OllamaGenerateResponse> {
    const url = `${this.baseUrl}/api/generate`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, stream: true }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Ollama API error (${response.status}): ${errorText}`);
      }

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.trim()) {
            try {
              yield JSON.parse(line) as OllamaGenerateResponse;
            } catch {
              // Ignore parse errors
            }
          }
        }
      }

      if (buffer.trim()) {
        try {
          yield JSON.parse(buffer) as OllamaGenerateResponse;
        } catch {
          // Ignore
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Ollama request timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async chat(request: OllamaChatRequest): Promise<OllamaChatResponse> {
    return this.fetch<OllamaChatResponse>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async *chatStream(request: OllamaChatRequest): AsyncGenerator<OllamaChatResponse> {
    const url = `${this.baseUrl}/api/chat`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, stream: true }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        throw new Error(`Ollama API error (${response.status}): ${errorText}`);
      }

      if (!response.body) {
        throw new Error('No response body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.trim()) {
            try {
              yield JSON.parse(line) as OllamaChatResponse;
            } catch {
              // Ignore parse errors
            }
          }
        }
      }

      if (buffer.trim()) {
        try {
          yield JSON.parse(buffer) as OllamaChatResponse;
        } catch {
          // Ignore
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Ollama request timeout after ${this.timeout}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async embed(request: OllamaEmbedRequest): Promise<OllamaEmbedResponse> {
    return this.fetch<OllamaEmbedResponse>('/api/embed', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  }

  async getModelInfo(name: string): Promise<{
    name: string;
    size: number;
    parameterSize: string;
    quantizationLevel: string;
    contextLength: number;
  } | null> {
    try {
      const models = await this.listModels();
      const model = models.find((m) => m.name === name || m.model === name);
      if (!model) return null;

      const details = model.details;
      return {
        name: model.name,
        size: model.size,
        parameterSize: details?.parameter_size ?? 'unknown',
        quantizationLevel: details?.quantization_level ?? 'unknown',
        contextLength: 8192,
      };
    } catch {
      return null;
    }
  }
}

export function createOllamaClient(config: OllamaConfig): OllamaClient {
  return new OllamaClient(config);
}