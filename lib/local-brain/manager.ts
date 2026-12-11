import { OllamaClient } from './ollama';
import {
  DEFAULT_LOCAL_BRAIN_CONFIG,
} from './types';
import type {
  LocalModel,
  LocalBrainConfig,
  ModelPullProgress,
  HealthCheckResult,
  OllamaModel,
} from './types';

export class LocalBrainManager {
  private config: LocalBrainConfig;
  private client: OllamaClient;
  private models: Map<string, LocalModel> = new Map();
  private lastHealthCheck: number = 0;
  private healthCheckInterval: ReturnType<typeof setInterval> | null = null;
  private pullProgressCallbacks: Map<string, (progress: ModelPullProgress) => void> = new Map();

  constructor(config?: Partial<LocalBrainConfig>) {
    this.config = { ...DEFAULT_LOCAL_BRAIN_CONFIG, ...config };
    this.client = new OllamaClient({ baseUrl: this.config.baseUrl });
  }

  getConfig(): LocalBrainConfig {
    return { ...this.config };
  }

  updateConfig(updates: Partial<LocalBrainConfig>): LocalBrainConfig {
    const oldUrl = this.config.baseUrl;
    this.config = { ...this.config, ...updates };

    if (updates.baseUrl && updates.baseUrl !== oldUrl) {
      this.client = new OllamaClient({ baseUrl: this.config.baseUrl });
      this.models.clear();
      this.lastHealthCheck = 0;
    }

    if (updates.healthCheckInterval) {
      this.restartHealthCheck();
    }

    return this.getConfig();
  }

  isEnabled(): boolean {
    return this.config.enabled === true;
  }

  getBaseUrl(): string {
    return this.config.baseUrl;
  }

  async isAvailable(): Promise<boolean> {
    try {
      const health = await this.client.healthCheck();
      return health.available;
    } catch {
      return false;
    }
  }

  async listModels(forceRefresh = false): Promise<LocalModel[]> {
    if (!forceRefresh && this.models.size > 0 && Date.now() - this.lastHealthCheck < 60000) {
      return [...this.models.values()];
    }

    try {
      const ollamaModels = await this.client.listModels();
      const models: LocalModel[] = ollamaModels.map((m) => this.convertToLocalModel(m));

      this.models.clear();
      models.forEach((m) => this.models.set(m.id, m));
      this.lastHealthCheck = Date.now();

      return models;
    } catch (error) {
      console.error('[LocalBrain] Failed to list models:', error);
      return [];
    }
  }

  private convertToLocalModel(ollamaModel: OllamaModel): LocalModel {
    const capabilities: ('chat' | 'code' | 'vision' | 'embedding')[] = ['chat'];
    const name = ollamaModel.name.toLowerCase();

    if (name.includes('code') || name.includes('coder') || name.includes('deepseek-coder') || name.includes('starcoder')) {
      capabilities.push('code');
    }
    if (name.includes('vision') || name.includes('llava') || name.includes('bakllava') || name.includes('moondream')) {
      capabilities.push('vision');
    }
    if (name.includes('embed') || name.includes('nomic') || name.includes('all-minilm')) {
      capabilities.push('embedding');
    }

    return {
      id: ollamaModel.name,
      name: ollamaModel.name,
      provider: 'ollama',
      url: this.config.baseUrl,
      context: 8192,
      capabilities,
      status: 'available',
      lastCheckedAt: Date.now(),
      size: ollamaModel.size,
      parameterSize: ollamaModel.details?.parameter_size,
      quantizationLevel: ollamaModel.details?.quantization_level,
    };
  }

  getModel(id: string): LocalModel | undefined {
    return this.models.get(id);
  }

  getAllModels(): LocalModel[] {
    return [...this.models.values()];
  }

  async hasModel(modelId: string): Promise<boolean> {
    const models = await this.listModels();
    return models.some((m) => m.id === modelId || m.name === modelId);
  }

  getDefaultModel(): string | undefined {
    return this.config.defaultModel;
  }

  setDefaultModel(modelId: string): void {
    this.config.defaultModel = modelId;
  }

  async pullModel(modelName: string, onProgress?: (progress: ModelPullProgress) => void): Promise<void> {
    const existingModel = this.models.get(modelName);
    if (existingModel) {
      existingModel.status = 'pulling';
    } else {
      this.models.set(modelName, {
        id: modelName,
        name: modelName,
        provider: 'ollama',
        url: this.config.baseUrl,
        context: 8192,
        capabilities: ['chat'],
        status: 'pulling',
        lastCheckedAt: Date.now(),
      });
    }

    if (onProgress) {
      this.pullProgressCallbacks.set(modelName, onProgress);
    }

    try {
      await this.client.pullModel(modelName, (progress) => {
        const callback = this.pullProgressCallbacks.get(modelName);
        if (callback) callback(progress);
      });

      const models = await this.listModels(true);
      const pulledModel = models.find((m) => m.id === modelName || m.name === modelName);
      if (pulledModel) {
        pulledModel.status = 'available';
        this.models.set(pulledModel.id, pulledModel);
      }
    } catch (error) {
      const model = this.models.get(modelName);
      if (model) {
        model.status = 'unavailable';
      }
      throw error;
    } finally {
      this.pullProgressCallbacks.delete(modelName);
    }
  }

  async removeModel(modelName: string): Promise<void> {
    await this.client.deleteModel(modelName);
    this.models.delete(modelName);

    if (this.config.defaultModel === modelName) {
      this.config.defaultModel = undefined;
    }
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const result = await this.client.healthCheck();
    this.lastHealthCheck = Date.now();

    if (result.available) {
      const models = await this.listModels(true);
      result.modelCount = models.length;
    }

    return result;
  }

  getHealth(): {
    enabled: boolean;
    configured: boolean;
    available: boolean;
    modelCount: number;
    baseUrl: string;
    lastCheckedAt: number;
    defaultModel?: string;
  } {
    return {
      enabled: this.config.enabled,
      configured: true,
      available: this.lastHealthCheck > 0 && Date.now() - this.lastHealthCheck < 60000,
      modelCount: this.models.size,
      baseUrl: this.config.baseUrl,
      lastCheckedAt: this.lastHealthCheck,
      defaultModel: this.config.defaultModel,
    };
  }

  shouldUseLocal(preferLocal?: boolean): boolean {
    if (!this.config.enabled) return false;
    const prefer = preferLocal ?? this.config.preferLocal;
    return prefer && this.lastHealthCheck > 0 && Date.now() - this.lastHealthCheck < 60000;
  }

  startHealthCheck(intervalMs?: number): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }

    const interval = intervalMs ?? this.config.healthCheckInterval;
    this.healthCheckInterval = setInterval(async () => {
      try {
        await this.checkHealth();
      } catch (error) {
        console.error('[LocalBrain] Health check failed:', error);
      }
    }, interval);
  }

  stopHealthCheck(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
    }
  }

  private restartHealthCheck(): void {
    if (this.healthCheckInterval) {
      this.startHealthCheck();
    }
  }

  getClient(): OllamaClient {
    return this.client;
  }
}

let managerInstance: LocalBrainManager | null = null;

export function getLocalBrainManager(config?: Partial<LocalBrainConfig>): LocalBrainManager {
  if (!managerInstance) {
    managerInstance = new LocalBrainManager(config);
  } else if (config) {
    managerInstance.updateConfig(config);
  }
  return managerInstance;
}

export function resetLocalBrainManager(): void {
  if (managerInstance) {
    managerInstance.stopHealthCheck();
    managerInstance = null;
  }
}

export const localBrainManager = getLocalBrainManager();