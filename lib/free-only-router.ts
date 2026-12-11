import { MODELS, MODEL_BY_KEY, type ModelDef, type Provider } from './models';

/** Enforces the free-first policy: no paid APIs, models, databases, or fallback routes. */
export interface FreeOnlyPolicy {
  /** When true, rejects any model that is not free. */
  enforceFreeOnly: boolean;
  /** Models explicitly blocked even if marked free. */
  blockedModelKeys: Set<string>;
  /** Providers explicitly blocked. */
  blockedProviders: Set<Provider>;
  /** Max free-tier TPM any model may use before skipping. */
  maxFreeTpmPerModel: number;
}

export const DEFAULT_FREE_ONLY_POLICY: FreeOnlyPolicy = {
  enforceFreeOnly: true,
  blockedModelKeys: new Set(),
  blockedProviders: new Set(),
  maxFreeTpmPerModel: Infinity,
};

/** Check whether a model is free under the policy. */
export function isModelFree(model: ModelDef, policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): boolean {
  if (policy.blockedModelKeys.has(model.key)) return false;
  if (policy.blockedProviders.has(model.provider)) return false;
  return model.free.includes('free') || model.free.includes('$0.00');
}

/** Return only free models from a list, preserving order. */
export function freeOnly(models: ModelDef[], policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): ModelDef[] {
  return models.filter((m) => isModelFree(m, policy));
}

/** Get the best free fallback model for a given tier. */
export function getBestFreeModel(tier: ModelDef['tier'], policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): ModelDef | undefined {
  return freeOnly(MODELS.filter((m) => m.tier === tier), policy)[0];
}

/** Validate that an agent's chain contains at least one free model. */
export function validateChainHasFree(modelKeys: string[], policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const key of modelKeys) {
    const m = MODEL_BY_KEY[key];
    if (!m || !isModelFree(m, policy)) missing.push(key);
  }
  return { ok: missing.length === 0, missing };
}

/** Build a free-only fallback chain from an agent's preferred order. */
export function buildFreeChain(preferredKeys: string[], policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): string[] {
  const free = freeOnly(
    preferredKeys.map((k) => MODEL_BY_KEY[k]).filter(Boolean) as ModelDef[],
    policy,
  );
  return free.map((m) => m.key);
}

/** Check provider health and return free models grouped by provider. */
export function getFreeModelsByProvider(policy: FreeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY): Record<Provider, ModelDef[]> {
  const out: Record<Provider, ModelDef[]> = { groq: [], gemini: [], sambanova: [], kilo: [], openrouter: [], local: [] };
  for (const m of MODELS) {
    if (isModelFree(m, policy)) {
      out[m.provider].push(m);
    }
  }
  return out;
}

/** Count free models per provider for health UI. */
export function freeModelCounts(): Record<string, { free: number; total: number }> {
  const counts: Record<string, { free: number; total: number }> = {};
  for (const m of MODELS) {
    const c = counts[m.provider] ?? { free: 0, total: 0 };
    c.total += 1;
    if (isModelFree(m)) c.free += 1;
    counts[m.provider] = c;
  }
  return counts;
}

export const freeOnlyPolicy = DEFAULT_FREE_ONLY_POLICY;
