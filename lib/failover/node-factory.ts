import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { providerConfigured, type ModelDef, type Provider, PROVIDER_LABEL } from '../models';
import { redactSecrets } from '../security';
import type { ModelNode } from './types';
import { createOllamaLanguageModel } from '../local-brain/adapter';
import { getLocalBrainManager } from '../local-brain/manager';

function isFreeModelId(id: string): boolean {
  return id.endsWith(':free') || id === 'kilo-auto/free' || id === 'openrouter/free';
}

let kiloKeyBlockedUntil = 0;

const kiloFetch: typeof fetch = async (input, init) => {
  const key = process.env.KILO_API_KEY?.trim();
  const headers = new Headers(init?.headers);
  if (key && Date.now() >= kiloKeyBlockedUntil) {
    headers.set('Authorization', 'Bearer ' + key);
  } else {
    headers.delete('Authorization');
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && headers.has('Authorization')) {
    kiloKeyBlockedUntil = Date.now() + 15 * 60_000;
    headers.delete('Authorization');
    return fetch(input, { ...init, headers });
  }
  return res;
};

function createNode(def: ModelDef): ModelNode | null {
  if (def.provider !== 'kilo' && def.provider !== 'local' && !providerConfigured(def.provider)) return null;
  if ((def.provider === 'kilo' || def.provider === 'openrouter') && !isFreeModelId(def.id)) return null;

  const providerName =
    def.provider === 'gemini' ? 'Gemini' :
    def.provider === 'groq' ? 'Groq' :
    def.provider === 'kilo' ? 'Kilo' :
    def.provider === 'local' ? 'Local' : 'OpenRouter';
  const label = providerName + ' / ' + def.label;

  let create: () => LanguageModel;
  if (def.provider === 'groq') {
    create = () => createGroq({ apiKey: process.env.GROQ_API_KEY as string })(def.id);
  } else if (def.provider === 'gemini') {
    create = () => createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY as string })(def.id);
  } else if (def.provider === 'kilo') {
    create = () =>
      createOpenAICompatible({
        name: 'kilo',
        apiKey: 'kilo-free',
        baseURL: 'https://ai-gateway.kilo.ai/api/v1',
        fetch: kiloFetch,
      }).chatModel(def.id);
  } else if (def.provider === 'local') {
    const manager = getLocalBrainManager();
    create = () => createOllamaLanguageModel({
      model: def.id,
      baseUrl: manager.getBaseUrl(),
    });
  } else {
    const id = process.env.OPENROUTER_MODEL?.trim() || def.id;
    if (!isFreeModelId(id)) return null;
    create = () => createOpenAICompatible({ name: 'openrouter', apiKey: process.env.OPENROUTER_API_KEY as string, baseURL: 'https://openrouter.ai/api/v1' }).chatModel(id);
  }
  return { def, key: def.key, label, create };
}

export { isFreeModelId, kiloFetch, createNode };