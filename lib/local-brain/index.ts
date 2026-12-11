export * from './types';
export * from './ollama';
export * from './adapter';
export * from './manager';
export * from './registry';

import { LocalBrainManager, getLocalBrainManager, localBrainManager } from './manager';
import { ModelRegistry, getModelRegistry, modelRegistry } from './registry';
import { createOllamaLanguageModel, ollama } from './adapter';
import { OllamaClient } from './ollama';
import type {
  LocalModel,
  LocalBrainConfig,
  OllamaConfig,
  OllamaModel,
  OllamaChatMessage,
  OllamaOptions,
  HealthCheckResult,
  ModelPullProgress,
} from './types';

export {
  LocalBrainManager,
  getLocalBrainManager,
  localBrainManager,
  ModelRegistry,
  getModelRegistry,
  modelRegistry,
  createOllamaLanguageModel,
  ollama,
  OllamaClient,
};

export type {
  LocalModel,
  LocalBrainConfig,
  OllamaConfig,
  OllamaModel,
  OllamaChatMessage,
  OllamaOptions,
  HealthCheckResult,
  ModelPullProgress,
};

export const LOCAL_BRAIN_VERSION = '1.0.0';

export function createLocalBrain(config?: Partial<LocalBrainConfig>) {
  const manager = getLocalBrainManager(config);
  const registry = getModelRegistry({ config });

  return {
    manager,
    registry,
    createLanguageModel: (modelId: string) => createOllamaLanguageModel({
      model: modelId,
      baseUrl: manager.getBaseUrl(),
    }),
  };
}