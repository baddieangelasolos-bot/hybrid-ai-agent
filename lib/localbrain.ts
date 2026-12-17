// Local Brain (D9): your own computer (for example Ollama) as the first model, with cloud models as the automatic backup.
// Pure helpers, used by the browser (settings) and the server (routing).

export interface LocalBrain {
  /** OFF (default): EDITH never contacts the local endpoint. ON: it asks the local models first, then falls back to the cloud chain. */
  enabled: boolean;
  /** Model names exactly as your local server lists them (for example "llama3.2:3b"). */
  models: string[];
}

export const DEFAULT_LOCAL_BRAIN: LocalBrain = { enabled: false, models: [] };

const NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/;
export const MAX_LOCAL_MODELS = 5;

export function validLocalModelName(name: unknown): name is string {
  return typeof name === 'string' && NAME.test(name);
}

export function normalizeLocalBrain(raw: unknown): LocalBrain {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const models = Array.isArray(r.models) ? [...new Set(r.models.filter(validLocalModelName))].slice(0, MAX_LOCAL_MODELS) : [];
  return { enabled: r.enabled === true, models };
}
