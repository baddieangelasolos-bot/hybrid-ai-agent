/**
 * Local Brain Mode - Ollama / Local Models via Tunnel
 * Allows EDITH to run models locally through a tunnel connection.
 * Toggle in Settings to enable local model execution instead of cloud APIs.
 */

export interface LocalModel {
  id: string;
  name: string;
  provider: 'ollama' | 'llama.cpp' | 'lmstudio' | 'text-gen-webui';
  url: string;
  context: number;
  capabilities: ('chat' | 'code' | 'vision' | 'embedding')[];
  status: 'available' | 'unavailable' | 'unknown';
  lastCheckedAt?: number;
}

export interface LocalBrainConfig {
  enabled: boolean;
  tunnelUrl?: string; // Cloudflare Tunnel URL for remote access
  localUrl?: string; // Local Ollama URL (e.g., http://127.0.0.1:11434)
  defaultModel?: string;
  autoFallback: boolean; // Fall back to cloud if local unavailable
  preferLocal: boolean; // Prefer local over cloud when available
}

const DEFAULT_CONFIG: LocalBrainConfig = {
  enabled: false,
  tunnelUrl: undefined,
  localUrl: 'http://127.0.0.1:11434',
  defaultModel: undefined,
  autoFallback: true,
  preferLocal: true,
};

/**
 * Local Brain Manager - manages local model connections and health.
 */
export class LocalBrainManager {
  private config: LocalBrainConfig;
  private models: Map<string, LocalModel> = new Map();
  private lastHealthCheck: number = 0;
  private healthCheckInterval = 30000; // 30 seconds

  constructor(config?: Partial<LocalBrainConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /** Get current config. */
  getConfig(): LocalBrainConfig {
    return { ...this.config };
  }

  /** Update config. */
  updateConfig(updates: Partial<LocalBrainConfig>): LocalBrainConfig {
    this.config = { ...this.config, ...updates };
    return this.getConfig();
  }

  /** Check if local brain is enabled. */
  isEnabled(): boolean {
    return this.config.enabled === true;
  }

  /** Get the effective base URL for local model access. */
  getBaseUrl(): string | undefined {
    return this.config.tunnelUrl ?? this.config.localUrl;
  }

  /** Check if local models are reachable. */
  async isAvailable(): Promise<boolean> {
    const url = this.getBaseUrl();
    if (!url) return false;

    try {
      const res = await fetch(`${url}/api/tags`, {
        signal: AbortSignal.timeout(5000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  /** List available local models. */
  async listModels(): Promise<LocalModel[]> {
    const url = this.getBaseUrl();
    if (!url) return [];

    try {
      const res = await fetch(`${url}/api/tags`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return [];

      const data = await res.json();
      const models: LocalModel[] = (data.models ?? []).map((m: any) => ({
        id: m.name,
        name: m.name,
        provider: 'ollama',
        url,
        context: m.context ?? 8192,
        capabilities: m.capabilities ?? ['chat'],
        status: 'available',
        lastCheckedAt: Date.now(),
      }));

      models.forEach((m) => this.models.set(m.id, m));
      this.lastHealthCheck = Date.now();
      return models;
    } catch {
      return [];
    }
  }

  /** Get a specific model by ID. */
  getModel(id: string): LocalModel | undefined {
    return this.models.get(id);
  }

  /** Get all known models. */
  getAllModels(): LocalModel[] {
    return [...this.models.values()];
  }

  /** Check if a model is available locally. */
  async hasModel(modelId: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some((m) => m.id === modelId || m.name === modelId);
  }

  /** Get the default local model. */
  getDefaultModel(): string | undefined {
    return this.config.defaultModel;
  }

  /** Determine if a request should use local or cloud. */
  shouldUseLocal(preferLocal?: boolean): boolean {
    if (!this.config.enabled) return false;
    const prefer = preferLocal ?? this.config.preferLocal;
    return prefer && this.lastHealthCheck > 0 && Date.now() - this.lastHealthCheck < 60000;
  }

  /** Get health status. */
  getHealth(): {
    enabled: boolean;
    configured: boolean;
    available: boolean;
    modelCount: number;
    baseUrl?: string;
    lastCheckedAt?: number;
  } {
    const url = this.getBaseUrl();
    return {
      enabled: this.config.enabled,
      configured: Boolean(url),
      available: this.lastHealthCheck > 0 && Date.now() - this.lastHealthCheck < 60000,
      modelCount: this.models.size,
      baseUrl: url,
      lastCheckedAt: this.lastHealthCheck,
    };
  }
}

export const localBrainManager = new LocalBrainManager();
