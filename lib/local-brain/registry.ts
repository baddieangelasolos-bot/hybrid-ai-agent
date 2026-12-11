import { LocalBrainManager, getLocalBrainManager } from './manager';
import { createOllamaLanguageModel } from './adapter';
import type { LocalModel, LocalBrainConfig } from './types';
import type { LanguageModel } from 'ai';

export interface RegistryModel {
  id: string;
  name: string;
  provider: 'ollama';
  capabilities: ('chat' | 'code' | 'vision' | 'embedding')[];
  context: number;
  status: 'available' | 'unavailable' | 'unknown' | 'pulling';
  lastCheckedAt?: number;
  size?: number;
  parameterSize?: string;
  quantizationLevel?: string;
  languageModel?: LanguageModel;
}

export interface ModelRegistryOptions {
  config?: Partial<LocalBrainConfig>;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export class ModelRegistry {
  private manager: LocalBrainManager;
  private models: Map<string, RegistryModel> = new Map();
  private refreshInterval: ReturnType<typeof setInterval> | null = null;
  private autoRefresh: boolean;
  private refreshIntervalMs: number;

  constructor(options: ModelRegistryOptions = {}) {
    this.manager = getLocalBrainManager(options.config);
    this.autoRefresh = options.autoRefresh ?? true;
    this.refreshIntervalMs = options.refreshInterval ?? 30000;

    if (this.autoRefresh) {
      this.startAutoRefresh();
    }
  }

  async refresh(): Promise<RegistryModel[]> {
    const localModels = await this.manager.listModels(true);

    this.models.clear();

    for (const model of localModels) {
      const registryModel: RegistryModel = {
        id: model.id,
        name: model.name,
        provider: model.provider,
        capabilities: model.capabilities,
        context: model.context,
        status: model.status,
        lastCheckedAt: model.lastCheckedAt,
        size: model.size,
        parameterSize: model.parameterSize,
        quantizationLevel: model.quantizationLevel,
      };

      this.models.set(model.id, registryModel);
    }

    return [...this.models.values()];
  }

  getModel(id: string): RegistryModel | undefined {
    return this.models.get(id);
  }

  getAllModels(): RegistryModel[] {
    return [...this.models.values()];
  }

  getAvailableModels(): RegistryModel[] {
    return [...this.models.values()].filter((m) => m.status === 'available');
  }

  getModelsByCapability(capability: 'chat' | 'code' | 'vision' | 'embedding'): RegistryModel[] {
    return this.getAvailableModels().filter((m) => m.capabilities.includes(capability));
  }

  async getOrCreateLanguageModel(modelId: string): Promise<LanguageModel | null> {
    const model = this.models.get(modelId);
    if (!model) {
      const localModel = this.manager.getModel(modelId);
      if (!localModel) return null;
    }

    if (model?.languageModel) {
      return model.languageModel;
    }

    const languageModel = createOllamaLanguageModel({
      model: modelId,
      baseUrl: this.manager.getBaseUrl(),
    });

    if (model) {
      model.languageModel = languageModel;
    }

    return languageModel;
  }

  async pullModel(modelName: string, onProgress?: (progress: { status: string; completed?: number; total?: number }) => void): Promise<void> {
    await this.manager.pullModel(modelName, onProgress);
    await this.refresh();
  }

  async removeModel(modelName: string): Promise<void> {
    await this.manager.removeModel(modelName);
    this.models.delete(modelName);
  }

  async checkModelHealth(modelId: string): Promise<{ healthy: boolean; latency?: number; error?: string }> {
    const model = this.models.get(modelId);
    if (!model) {
      return { healthy: false, error: 'Model not found in registry' };
    }

    const start = Date.now();
    try {
      const languageModel = await this.getOrCreateLanguageModel(modelId);
      if (!languageModel) {
        return { healthy: false, error: 'Failed to create language model' };
      }

      // LanguageModel is a union type; we know our models have doGenerate
      const lm = languageModel as unknown as {
        doGenerate: (options: Record<string, unknown>) => Promise<unknown>;
      };
      await lm.doGenerate({
        prompt: [{ role: 'user', content: 'ping' }],
        maxOutputTokens: 1,
      });

      return { healthy: true, latency: Date.now() - start };
    } catch (error) {
      return { healthy: false, latency: Date.now() - start, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  }

  async checkAllModelsHealth(): Promise<Map<string, { healthy: boolean; latency?: number; error?: string }>> {
    const results = new Map<string, { healthy: boolean; latency?: number; error?: string }>();

    for (const model of this.getAvailableModels()) {
      const health = await this.checkModelHealth(model.id);
      results.set(model.id, health);

      if (!health.healthy) {
        model.status = 'unavailable';
      }
    }

    return results;
  }

  getManager(): LocalBrainManager {
    return this.manager;
  }

  getConfig(): LocalBrainConfig {
    return this.manager.getConfig();
  }

  updateConfig(config: Partial<LocalBrainConfig>): LocalBrainConfig {
    return this.manager.updateConfig(config);
  }

  isEnabled(): boolean {
    return this.manager.isEnabled();
  }

  startAutoRefresh(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
    }

    this.refreshInterval = setInterval(async () => {
      try {
        await this.refresh();
      } catch (error) {
        console.error('[ModelRegistry] Auto-refresh failed:', error);
      }
    }, this.refreshIntervalMs);
  }

  stopAutoRefresh(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval);
      this.refreshInterval = null;
    }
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
    return this.manager.getHealth();
  }
}

let registryInstance: ModelRegistry | null = null;

export function getModelRegistry(options?: ModelRegistryOptions): ModelRegistry {
  if (!registryInstance) {
    registryInstance = new ModelRegistry(options);
  }
  return registryInstance;
}

export function resetModelRegistry(): void {
  if (registryInstance) {
    registryInstance.stopAutoRefresh();
    registryInstance = null;
  }
}

export const modelRegistry = getModelRegistry();