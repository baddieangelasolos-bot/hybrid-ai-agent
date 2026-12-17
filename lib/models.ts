/**
 * Single source of truth for every model the app can use.
 * Chains per agent live in lib/agents.ts and refer to models by key ("provider:id").
 * Every chain entry is checked at runtime against the provider's live model catalog
 * (a free call that uses no tokens), so a retired or misspelled id is skipped, never fatal.
 */

export type Provider = 'groq' | 'gemini' | 'openrouter' | 'kilo' | 'mistral' | 'deepseek' | 'sambanova' | 'experimental' | 'local' | 'nvidia';
export type Tier = 'frontier' | 'strong' | 'fast' | 'tiny';
export type ReasoningKind = 'gemini' | 'gpt-oss' | 'qwen' | 'none';

export interface ModelDef {
  key: string;
  provider: Provider;
  id: string;
  label: string;
  tier: Tier;
  vision: boolean;
  /** PDF, audio and video understanding. */
  docs: boolean;
  tools: boolean;
  ctx: number;
  maxOut: number;
  /** Free-plan input budget per minute. Requests that would not fit skip the model. */
  inTpm?: number;
  reasoning: ReasoningKind;
  free: string;
  best: string;
}

const k = (provider: Provider, id: string) => provider + ':' + id;

function def(p: Omit<ModelDef, 'key'>): ModelDef {
  return { ...p, key: k(p.provider, p.id) };
}

export const MODELS: ModelDef[] = [
  /* ------------------------------- Google AI Studio ------------------------------- */
  def({ provider: 'gemini', id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'frontier', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free tier (only Gemini 4 model that is free)', best: 'Hardest coding, agents, long documents' }),
  def({ provider: 'gemini', id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'strong', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free tier', best: 'Strong all-rounder, writing, coding' }),
  def({ provider: 'gemini', id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', tier: 'strong', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free via API', best: 'Solid mid-tier coding and tool use' }),
  def({ provider: 'gemini', id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview', tier: 'strong', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free via API', best: 'Reliable older fallback' }),
  def({ provider: 'gemini', id: 'gemma-4-31b-it', label: 'Gemma 4 31B', tier: 'strong', vision: true, docs: false, tools: true, ctx: 256_000, maxOut: 8192, reasoning: 'none', free: 'Free only (open weights)', best: 'Math, logic and code for its size' }),
  def({ provider: 'gemini', id: 'gemma-4-26b-a4b-it', label: 'Gemma 4 26B MoE', tier: 'fast', vision: true, docs: false, tools: true, ctx: 256_000, maxOut: 8192, reasoning: 'none', free: 'Free only (open weights)', best: 'Fast open-weight answers' }),
  def({ provider: 'gemini', id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'fast', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free tier', best: 'High-volume, low-latency tasks' }),
  def({ provider: 'gemini', id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', tier: 'tiny', vision: true, docs: true, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'gemini', free: 'Free tier', best: 'Last-resort lightweight' }),

  /* ------------------------------------ Groq ------------------------------------ */
  def({ provider: 'groq', id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'gpt-oss', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Lead orchestrator: fast reasoning and tool use' }),
  def({ provider: 'groq', id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', tier: 'strong', vision: true, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'qwen', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Multilingual, vision, coding' }),
  def({ provider: 'groq', id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', tier: 'fast', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'gpt-oss', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Very fast everyday answers' }),

  /* -------------------------------- Kilo Gateway -------------------------------- */
  def({ provider: 'kilo', id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra 550B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Deep reasoning, 1M context coding and research' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super VL', tier: 'strong', vision: true, docs: false, tools: true, ctx: 1_000_000, maxOut: 131072, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: '1M context multimodal vision, coding and docs' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning', tier: 'fast', vision: false, docs: false, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Fast 1M context text and agent fallback' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', label: 'Nemotron 3 Nano Omni 30B', tier: 'fast', vision: true, docs: false, tools: true, ctx: 256_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Compact multimodal reasoning fallback' }),
  def({ provider: 'kilo', id: 'kilo-auto/free', label: 'Kilo Auto Free', tier: 'strong', vision: false, docs: false, tools: true, ctx: 256_000, maxOut: 32768, reasoning: 'none', free: '$0.00 free router (Kilo Gateway)', best: 'Automatically routes to active free models' }),
  def({ provider: 'kilo', id: 'openrouter/free', label: 'OpenRouter Pool (via Kilo)', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 16384, reasoning: 'none', free: '$0.00 free router (Kilo Gateway)', best: 'Routes across active OpenRouter free models' }),

  /* --------------------------------- OpenRouter --------------------------------- */
  def({ provider: 'openrouter', id: 'openai/gpt-oss-120b:free', label: 'OpenRouter free model', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, reasoning: 'none', free: 'Free models, about 50 req/day', best: 'Fourth provider if Google, Groq and Kilo are out' }),
  /* ---- Mistral (free Experiment plan, per-model limits) ---- */
  def({ provider: 'mistral', id: 'mistral-large-4-0', label: 'Mistral Large 4', tier: 'frontier', vision: true, docs: false, tools: true, ctx: 256000, maxOut: 8192, reasoning: 'none', free: 'Free Experiment plan (Mistral La Plateforme)', best: 'Strongest Mistral model' }),
  def({ provider: 'mistral', id: 'mistral-medium-latest', label: 'Mistral Medium', tier: 'strong', vision: true, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Free Experiment plan (Mistral La Plateforme)', best: 'Balanced, understands images' }),
  def({ provider: 'mistral', id: 'mistral-small-latest', label: 'Mistral Small 4', tier: 'fast', vision: true, docs: false, tools: true, ctx: 256000, maxOut: 8192, reasoning: 'none', free: 'Free Experiment plan (Mistral La Plateforme)', best: 'Fast and cheap, understands images' }),
  def({ provider: 'mistral', id: 'ministral-8b-latest', label: 'Ministral 3 8B', tier: 'fast', vision: true, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Free Experiment plan (Mistral La Plateforme)', best: 'Very fast' }),
  def({ provider: 'mistral', id: 'ministral-3b-latest', label: 'Ministral 3 3B', tier: 'tiny', vision: true, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Free Experiment plan (Mistral La Plateforme)', best: 'Fastest, tiny' }),
  /* ---- SambaNova (free tier) ---- */
  def({ provider: 'sambanova', id: 'gpt-oss-120b', label: 'GPT-OSS 120B (SambaNova)', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131072, maxOut: 8192, reasoning: 'none', free: 'Free tier (SambaNova Cloud)', best: 'Very fast open model' }),
  def({ provider: 'sambanova', id: 'MiniMax-M3.1-Flash', label: 'MiniMax M3.1 Flash', tier: 'strong', vision: true, docs: false, tools: true, ctx: 1000000, maxOut: 8192, reasoning: 'none', free: 'Free tier (SambaNova Cloud)', best: '1M context, understands images' }),
  def({ provider: 'sambanova', id: 'gemma-4-31B-it', label: 'Gemma 4 31B (SambaNova)', tier: 'strong', vision: true, docs: false, tools: true, ctx: 131072, maxOut: 8192, reasoning: 'none', free: 'Free tier (SambaNova Cloud)', best: 'Understands images' }),
  def({ provider: 'sambanova', id: 'GLM-5.3', label: 'GLM 5.3', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 1000000, maxOut: 8192, reasoning: 'none', free: 'Free tier (SambaNova Cloud)', best: '1M context, strong reasoning' }),
  /* ---- DeepSeek (pay-as-you-go, kept last so free models are tried first) ---- */
  def({ provider: 'deepseek', id: 'deepseek-flash', label: 'DeepSeek V4.1 Flash', tier: 'strong', vision: true, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Pay-as-you-go: uses your DeepSeek balance', best: 'Fast and capable' }),
  def({ provider: 'deepseek', id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Pay-as-you-go: uses your DeepSeek balance', best: 'Deep reasoning and code' }),
  /* ---- Experiential Labs (set EXPERIMENTAL_LAB_BASE_URL and EXPERIMENTAL_LAB_API_KEY to switch it on) ---- */
  def({ provider: 'nvidia', id: 'nvidia/llama-3.3-nemotron-super-49b-v1', label: 'Nemotron Super 49B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Free NVIDIA API Catalog key (about 40 requests/min, no card)', best: 'Balanced, good with tools' }),
  def({ provider: 'nvidia', id: 'nvidia/llama-3.1-nemotron-ultra-253b-v1', label: 'Nemotron Ultra 253B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Free NVIDIA API Catalog key (about 40 requests/min, no card)', best: 'Deep reasoning, slower' }),
  def({ provider: 'nvidia', id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B (NVIDIA)', tier: 'strong', vision: false, docs: false, tools: true, ctx: 128000, maxOut: 4096, reasoning: 'none', free: 'Free NVIDIA API Catalog key (about 40 requests/min, no card)', best: 'Reliable all-rounder' }),
  def({ provider: 'nvidia', id: 'meta/llama-4-maverick-17b-128e-instruct', label: 'Llama 4 Maverick (NVIDIA)', tier: 'strong', vision: true, docs: false, tools: true, ctx: 128000, maxOut: 4096, reasoning: 'none', free: 'Free NVIDIA API Catalog key (about 40 requests/min, no card)', best: 'Understands images' }),
  def({ provider: 'experimental', id: 'deepseek-v4.1-flash-1017', label: 'DeepSeek V4.1 Flash (Experiential Labs)', tier: 'strong', vision: false, docs: false, tools: true, ctx: 128000, maxOut: 8192, reasoning: 'none', free: 'Experiential Labs: included free on every plan (10 requests a minute per model)', best: 'Fast second model on the Experiential Labs gateway' }),
];

export const MODEL_BY_KEY: Record<string, ModelDef> = Object.fromEntries(MODELS.map((m) => [m.key, m]));

export interface SpecialModel {
  id: string;
  provider: Provider;
  label: string;
  role: string;
  note: string;
}

/** Non-chat models: used by dedicated server features, not by the chat chains. */
export const SPECIAL_MODELS: SpecialModel[] = [
  { id: 'whisper-large-v3-turbo', provider: 'groq', label: 'Whisper Large v3 Turbo', role: 'Voice and audio transcription (first choice)', note: 'Fast speech-to-text, 99 languages including Bengali' },
  { id: 'whisper-large-v3', provider: 'groq', label: 'Whisper Large v3', role: 'Transcription fallback', note: 'Most accurate Whisper' },
  { id: 'meta-llama/llama-prompt-guard-2-86m', provider: 'groq', label: 'Llama Prompt Guard 2 86M', role: 'Blocks prompt-injection in web pages', note: 'Screens every page the Researcher reads' },
  { id: 'meta-llama/llama-prompt-guard-2-22m', provider: 'groq', label: 'Llama Prompt Guard 2 22M', role: 'Prompt guard fallback', note: 'Smaller, faster guard' },
  { id: 'openai/gpt-oss-safeguard-20b', provider: 'groq', label: 'GPT-OSS Safeguard 20B', role: 'Policy classifier (reserved)', note: 'Available for custom safety rules' },
  { id: 'canopylabs/orpheus-v1-english', provider: 'groq', label: 'Orpheus English', role: 'Text-to-speech (reserved)', note: 'Needs one-time terms acceptance in the Groq console' },
  { id: 'canopylabs/orpheus-arabic-saudi', provider: 'groq', label: 'Orpheus Arabic', role: 'Text-to-speech (reserved)', note: 'Needs one-time terms acceptance in the Groq console' },
];

export const PROVIDER_LABEL: Record<Provider, string> = { groq: 'Groq', gemini: 'Google AI Studio', kilo: 'Kilo Gateway', openrouter: 'OpenRouter', mistral: 'Mistral', deepseek: 'DeepSeek', sambanova: 'SambaNova', experimental: 'Experiential Labs', local: 'Local Brain', nvidia: 'NVIDIA NIM' };
export const PROVIDER_ENV: Record<Provider, string> = { groq: 'GROQ_API_KEY', gemini: 'GEMINI_API_KEY', kilo: 'KILO_API_KEY', openrouter: 'OPENROUTER_API_KEY', mistral: 'MISTRAL_API_KEY', deepseek: 'DEEPSEEK_API_KEY', sambanova: 'SAMBANOVA_API_KEY', experimental: 'EXPERIMENTAL_LAB_API_KEY', local: 'LOCAL_BRAIN_URL', nvidia: 'NVIDIA_API_KEY' };

/** A model on the user's own computer. Not in the static list: the user names it in Local Brain settings. */
export function localModelDef(name: string): ModelDef {
  return { key: 'local:' + name, provider: 'local', id: name, label: name + ' (local)', tier: 'strong', vision: false, docs: false, tools: true, ctx: 32000, maxOut: 4096, reasoning: 'none', free: 'Runs on your own computer (Local Brain): no cost.', best: 'Private, runs on your hardware' };
}

export function providerConfigured(p: Provider): boolean {
  return Boolean(process.env[PROVIDER_ENV[p]]?.trim());
}
