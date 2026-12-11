/**
 * Single source of truth for every model the app can use.
 * Chains per agent live in lib/agents.ts and refer to models by key ("provider:id").
 * Every chain entry is checked at runtime against the provider's live model catalog
 * (a free call that uses no tokens), so a retired or misspelled id is skipped, never fatal.
 */

export type Provider = 'groq' | 'gemini' | 'sambanova' | 'openrouter' | 'kilo' | 'local';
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

  /* ---------------------------------- SambaNova --------------------------------- */
  def({ provider: 'sambanova', id: 'gpt-oss-120b', label: 'GPT-OSS 120B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Free tier: 20 req/min, 20 req/day, 200K tok/day', best: 'Ultra-fast RDU inference, reasoning and tool use' }),
  def({ provider: 'sambanova', id: 'gemma-4-31B-it', label: 'Gemma 4 31B', tier: 'strong', vision: true, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Free tier: 20 req/min, 20 req/day, 200K tok/day', best: 'Fast vision, coding and multimodal reasoning' }),

  /* ------------------------------------ Groq ------------------------------------ */
  def({ provider: 'groq', id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'gpt-oss', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Lead orchestrator: fast reasoning and tool use' }),
  def({ provider: 'groq', id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', tier: 'strong', vision: true, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'qwen', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Multilingual, vision, coding' }),
  def({ provider: 'groq', id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B', tier: 'fast', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, inTpm: 8000, reasoning: 'gpt-oss', free: '30 req/min, 1K req/day, 8K tokens/min', best: 'Very fast everyday answers' }),

  /* -------------------------------- Kilo Gateway -------------------------------- */
  def({ provider: 'kilo', id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra 550B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Deep reasoning, 1M context coding and research' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super VL', tier: 'strong', vision: true, docs: false, tools: true, ctx: 1_000_000, maxOut: 131072, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: '1M context multimodal vision, coding and docs' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning', tier: 'fast', vision: false, docs: false, tools: true, ctx: 1_000_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Fast 1M context text and agent fallback' }),
  def({ provider: 'kilo', id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', label: 'Nemotron 3 Nano Omni 30B', tier: 'fast', vision: true, docs: false, tools: true, ctx: 256_000, maxOut: 65536, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Compact multimodal reasoning fallback' }),
  def({ provider: 'kilo', id: 'baidu/ernie-5.5-flash-preview:free', label: 'ERNIE 5.5 Flash', tier: 'fast', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 16384, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Fast general-purpose fallback' }),
  def({ provider: 'kilo', id: 'liquid/lfm-3-1.7b:free', label: 'Liquid LFM 3 1.7B', tier: 'tiny', vision: false, docs: false, tools: true, ctx: 262_144, maxOut: 8192, reasoning: 'none', free: '$0.00 free tier (Kilo Gateway)', best: 'Ultra-light instant fallback' }),
  def({ provider: 'kilo', id: 'kilo-auto/free', label: 'Kilo Auto Free', tier: 'strong', vision: false, docs: false, tools: true, ctx: 256_000, maxOut: 32768, reasoning: 'none', free: '$0.00 free router (Kilo Gateway)', best: 'Automatically routes to active free models' }),
  def({ provider: 'kilo', id: 'openrouter/free', label: 'OpenRouter Pool (via Kilo)', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 16384, reasoning: 'none', free: '$0.00 free router (Kilo Gateway)', best: 'Routes across active OpenRouter free models' }),

  /* --------------------------------- OpenRouter --------------------------------- */
  def({ provider: 'openrouter', id: 'openai/gpt-oss-120b:free', label: 'OpenRouter free model', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 2048, reasoning: 'none', free: 'Free models, about 50 req/day', best: 'Fourth provider if Google, Groq and Kilo are out' }),
  def({ provider: 'openrouter', id: 'mistralai/mistral-nemo:free', label: 'Mistral Nemo', tier: 'strong', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 4096, reasoning: 'none', free: 'Free tier via OpenRouter', best: 'Multilingual, coding, reasoning' }),
  def({ provider: 'openrouter', id: 'deepseek-ai/deepseek-chat-v3-0324:free', label: 'DeepSeek Chat V3', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 8192, reasoning: 'none', free: 'Free tier via OpenRouter', best: 'Strong coding and reasoning, Chinese/English' }),
  def({ provider: 'openrouter', id: 'deepseek-ai/deepseek-r1:free', label: 'DeepSeek R1', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 8192, reasoning: 'none', free: 'Free tier via OpenRouter', best: 'Advanced reasoning, math, step-by-step' }),
  def({ provider: 'openrouter', id: 'nova-lite/nova-lite-v1:free', label: 'Supernova Lite', tier: 'fast', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 4096, reasoning: 'none', free: 'Free tier via OpenRouter', best: 'Fast general-purpose responses' }),
  def({ provider: 'openrouter', id: 'experimental/x-experimental:free', label: 'Experimental Lab Model', tier: 'strong', vision: false, docs: false, tools: true, ctx: 128_000, maxOut: 4096, reasoning: 'none', free: 'Free tier via OpenRouter', best: 'Experimental capabilities and edge features' }),

  /* ----------------------------------- Local ------------------------------------ */
  def({ provider: 'local', id: 'llama3.1:8b', label: 'Llama 3.1 8B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Strong general-purpose local model' }),
  def({ provider: 'local', id: 'llama3.1:70b', label: 'Llama 3.1 70B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Frontier local model for complex tasks' }),
  def({ provider: 'local', id: 'qwen2.5:7b', label: 'Qwen 2.5 7B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'qwen', free: 'Local (Ollama)', best: 'Strong coding and multilingual local model' }),
  def({ provider: 'local', id: 'qwen2.5:32b', label: 'Qwen 2.5 32B', tier: 'frontier', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'qwen', free: 'Local (Ollama)', best: 'Frontier coding and reasoning local model' }),
  def({ provider: 'local', id: 'codellama:13b', label: 'CodeLlama 13B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Specialized code generation local model' }),
  def({ provider: 'local', id: 'deepseek-coder:6.7b', label: 'DeepSeek Coder 6.7B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Specialized code generation local model' }),
  def({ provider: 'local', id: 'mistral-nemo:12b', label: 'Mistral Nemo 12B', tier: 'strong', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Multilingual reasoning local model' }),
  def({ provider: 'local', id: 'phi3.5:3.8b', label: 'Phi 3.5 Mini', tier: 'fast', vision: false, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Fast lightweight local model' }),
  def({ provider: 'local', id: 'llava:7b', label: 'LLaVA 7B', tier: 'strong', vision: true, docs: false, tools: true, ctx: 131_072, maxOut: 8192, reasoning: 'none', free: 'Local (Ollama)', best: 'Vision-capable local model' }),
  def({ provider: 'local', id: 'nomic-embed-text:latest', label: 'Nomic Embed Text', tier: 'tiny', vision: false, docs: false, tools: false, ctx: 8192, maxOut: 512, reasoning: 'none', free: 'Local (Ollama)', best: 'Local embedding model' }),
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

export const PROVIDER_LABEL: Record<Provider, string> = { groq: 'Groq', gemini: 'Google AI Studio', sambanova: 'SambaNova', kilo: 'Kilo Gateway', openrouter: 'OpenRouter', local: 'Local (Ollama)' };
export const PROVIDER_ENV: Record<Provider, string> = { groq: 'GROQ_API_KEY', gemini: 'GEMINI_API_KEY', sambanova: 'SAMBANOVA_API_KEY', kilo: 'KILO_API_KEY', openrouter: 'OPENROUTER_API_KEY', local: '' };
export const PROVIDER_PRIORITY: Provider[] = ['groq', 'gemini', 'kilo', 'sambanova', 'openrouter', 'local'];

export function providerConfigured(p: Provider): boolean {
  if (p === 'local') return true;
  return Boolean(process.env[PROVIDER_ENV[p]]?.trim());
}
