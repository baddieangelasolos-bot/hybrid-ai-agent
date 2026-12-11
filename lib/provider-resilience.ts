import { MODELS, MODEL_BY_KEY, providerConfigured, type Provider } from './models';

/** Provider resilience: automatic failover when a provider is down, exhausted, or misconfigured. */
export interface ProviderHealth {
  id: Provider;
  label: string;
  configured: boolean;
  healthy: boolean;
  reason: string;
  freeModelCount: number;
  nextFailover?: number;
}

const PROVIDER_PRIORITY: Provider[] = ['groq', 'gemini', 'kilo', 'sambanova', 'openrouter'];

/** Get health of all providers, ordered by failover priority. */
export function getProviderHealth(): ProviderHealth[] {
  const health: Record<string, ProviderHealth> = {};
  for (const p of PROVIDER_PRIORITY) {
    const configured = providerConfigured(p);
    const models = MODELS.filter((m) => m.provider === p);
    const freeModels = models.filter((m) => m.free.toLowerCase().includes('free') || m.free.includes('$0.00'));
    const healthy = configured && freeModels.length > 0;
    health[p] = {
      id: p,
      label: { groq: 'Groq', gemini: 'Google AI Studio', kilo: 'Kilo Gateway', sambanova: 'SambaNova', openrouter: 'OpenRouter', local: 'Local (Ollama)' }[p],
      configured,
      healthy,
      reason: configured ? (freeModels.length > 0 ? 'All systems go' : 'No free models available') : 'API key not configured',
      freeModelCount: freeModels.length,
    };
  }
  return PROVIDER_PRIORITY.map((p) => health[p]);
}

/** Get the next healthy provider for failover. */
export function getNextHealthyProvider(currentProvider?: Provider): Provider | undefined {
  const health = getProviderHealth();
  const startIdx = currentProvider ? PROVIDER_PRIORITY.indexOf(currentProvider) : -1;
  for (let i = 0; i < PROVIDER_PRIORITY.length; i++) {
    const idx = (startIdx + 1 + i) % PROVIDER_PRIORITY.length;
    if (health[idx].healthy) return PROVIDER_PRIORITY[idx];
  }
  return undefined;
}

/** Check if any provider is healthy. */
export function anyProviderHealthy(): boolean {
  return getProviderHealth().some((p) => p.healthy);
}

/** Get a free-only fallback chain ordered by provider priority. */
export function getFreeFallbackChain(modelKeys: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const p of PROVIDER_PRIORITY) {
    for (const key of modelKeys) {
      const m = MODEL_BY_KEY[key];
      if (!m || m.provider !== p) continue;
      if (!m.free.toLowerCase().includes('free') && !m.free.includes('$0.00')) continue;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

export const providerResilience = {
  getProviderHealth,
  getNextHealthyProvider,
  anyProviderHealthy,
  getFreeFallbackChain,
};
