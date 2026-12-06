import type { IconName } from '../components/Icons';
import { MODEL_BY_KEY } from './models';

export type AgentId =
  | 'auto'
  | 'coder'
  | 'expert'
  | 'leader'
  | 'meta'
  | 'planner'
  | 'oneforall'
  | 'study'
  | 'crawl'
  | 'retriever'
  | 'selfmod'
  | 'vercel'
  | 'translator'
  | 'image-gen'
  | 'reasoner'
  | 'researcher'
  | 'writer'
  | 'image'
  | 'quick'
  | 'vision';

export type Effort = 'minimal' | 'low' | 'medium' | 'high';

export type ToolGroup = 'repo' | 'selfrepo' | 'web' | 'image' | 'study' | 'workspace' | 'typescript' | 'code';

export interface AgentDef {
  id: AgentId;
  name: string;
  tagline: string;
  hue: string;
  icon: IconName;
  /** Ordered fallback chain of model IDs used by this agent. */
  chain: string[];
  effort: Effort;
  /** Give up on a model that has propagated this many ms of stalls. */
  ttftMs: number;
  maxSteps: number;
  /** Tool groups this agent may use. */
  tools?: ToolGroup[];
  /** When true, every tool call requires explicit user approval before running. */
  askAll?: boolean;
}

const AGENT_REGISTRY: Record<AgentId, AgentDef> = {
  auto: {
    id: 'auto',
    name: 'Auto',
    tagline: 'Let the router pick the best agent',
    hue: 'slate',
    icon: 'bolt',
    chain: ['google/gemini-2.5-pro', 'google/gemini-2.0-flash', 'openai/gpt-5-mini', 'openrouter/auto', 'x-ai/grok-4-fast', 'deepseek/deepseek-chat-v3-0324', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507', 'anthropic/claude-opus-4.6'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
  },
  coder: {
    id: 'coder',
    name: 'Coder',
    tagline: 'Write, refactor, and debug code',
    hue: 'blue',
    icon: 'code',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'workspace', 'code'],
  },
  expert: {
    id: 'expert',
    name: 'Expert',
    tagline: 'Deep research and technical answers',
    hue: 'purple',
    icon: 'brain',
    chain: ['google/gemini-2.5-pro', 'anthropic/claude-opus-4.6', 'openai/gpt-5-mini', 'x-ai/grok-4-fast', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'workspace'],
  },
  leader: {
    id: 'leader',
    name: 'Lead Orchestrator',
    tagline: 'Routes tasks to the best specialist agent',
    hue: 'indigo',
    icon: 'user',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['repo', 'selfrepo', 'web'],
  },
  meta: {
    id: 'meta',
    name: 'Meta',
    tagline: 'Think about thinking — self-improvement and meta-cognition',
    hue: 'pink',
    icon: 'spark',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['selfrepo', 'web', 'workspace'],
  },
  planner: {
    id: 'planner',
    name: 'Planner',
    tagline: 'Break goals into steps and track progress',
    hue: 'amber',
    icon: 'more',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
    tools: ['repo', 'selfrepo', 'web', 'workspace'],
  },
  oneforall: {
    id: 'oneforall',
    name: 'One for All',
    tagline: 'Full access to everything — manual selection only',
    hue: 'emerald',
    icon: 'shield',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 10,
    tools: ['repo', 'selfrepo', 'web', 'image', 'study', 'workspace', 'typescript', 'code'],
    askAll: true,
  },
  study: {
    id: 'study',
    name: 'Study',
    tagline: 'HSC (Bangladesh) curriculum help — NCTB, board exams, subjects',
    hue: 'rose',
    icon: 'book',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
    tools: ['study', 'web', 'repo'],
  },
  crawl: {
    id: 'crawl',
    name: 'Crawl',
    tagline: 'Browse and extract information from the web',
    hue: 'orange',
    icon: 'globe',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['web', 'repo'],
  },
  retriever: {
    id: 'retriever',
    name: 'Retriever',
    tagline: 'Search your personal files and knowledge base',
    hue: 'cyan',
    icon: 'search',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
    tools: ['selfrepo', 'workspace'],
  },
  selfmod: {
    id: 'selfmod',
    name: 'Self-Modifier',
    tagline: 'Modify this app — read, write, push files to GitHub',
    hue: 'violet',
    icon: 'edit',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 8,
    tools: ['selfrepo', 'repo', 'web', 'workspace', 'typescript', 'code'],
  },
  vercel: {
    id: 'vercel',
    name: 'Vercel',
    tagline: 'Deploy, check builds, and manage Vercel projects',
    hue: 'slate',
    icon: 'cloud',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
    tools: ['web', 'repo', 'selfrepo'],
  },
  translator: {
    id: 'translator',
    name: 'Translator',
    tagline: 'Translate between English and Bangla',
    hue: 'lime',
    icon: 'globe',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 3,
    tools: ['web', 'repo'],
  },
  'image-gen': {
    id: 'image-gen',
    name: 'Image Generator',
    tagline: 'Create images from descriptions',
    hue: 'fuchsia',
    icon: 'image',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'low',
    ttftMs: 3000,
    maxSteps: 2,
    tools: ['image', 'web'],
  },
  reasoner: {
    id: 'reasoner',
    name: 'Reasoner',
    tagline: 'Step-by-step math, logic, and reasoning',
    hue: 'amber',
    icon: 'alert',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['web', 'workspace'],
  },
  researcher: {
    id: 'researcher',
    name: 'Researcher',
    tagline: 'Search the web with source-backed answers',
    hue: 'blue',
    icon: 'search',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['web', 'repo'],
  },
  writer: {
    id: 'writer',
    name: 'Writer',
    tagline: 'Draft, rewrite, and polish text',
    hue: 'purple',
    icon: 'pen',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['web', 'repo'],
  },
  image: {
    id: 'image',
    name: 'Image Studio',
    tagline: 'Generate and edit images',
    hue: 'pink',
    icon: 'image',
    chain: ['google/gemini-2.5-pro', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'deepseek/deepseek-chat-v3-0324', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'low',
    ttftMs: 3000,
    maxSteps: 2,
    tools: ['image', 'web'],
  },
  quick: {
    id: 'quick',
    name: 'Quick',
    tagline: 'Instant short answers',
    hue: 'lime',
    icon: 'bolt',
    chain: ['google/gemini-3.5-flash-lite', 'google/gemini-3.1-flash-lite', 'openai/gpt-5-mini', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'deepseek/deepseek-chat-v3-0324', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'minimal',
    ttftMs: 1500,
    maxSteps: 2,
    tools: [],
  },
  vision: {
    id: 'vision',
    name: 'Vision',
    tagline: 'Analyze images and documents',
    hue: 'orange',
    icon: 'eye',
    chain: ['google/gemini-2.5-pro', 'google/gemini-3.8-flash', 'openai/gpt-5-mini', 'anthropic/claude-opus-4.6', 'google/gemini-2.0-flash', 'openrouter/auto', 'x-ai/grok-4-fast', 'deepseek/deepseek-chat-v3-0324', 'meta-llama/llama-4-maverick', 'qwen/qwen3-235b-a22b-2507'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['web', 'repo'],
  },
};

/** Backwards-compatible alias for modules that import AGENTS directly. */
export const AGENTS = AGENT_REGISTRY;

export const AGENT_ORDER: AgentId[] = [
  'auto',
  'leader',
  'coder',
  'expert',
  'planner',
  'oneforall',
  'study',
  'crawl',
  'retriever',
  'selfmod',
  'vercel',
  'translator',
  'reasoner',
  'researcher',
  'writer',
  'image',
  'quick',
  'vision',
  'image-gen',
  'meta',
];

export function getAgent(id: AgentId): AgentDef {
  return AGENT_REGISTRY[id];
}

export function listAgents(): AgentDef[] {
  return AGENT_ORDER.map((id) => AGENT_REGISTRY[id]);
}

export function canRouteTo(id: AgentId): boolean {
  // 'oneforall' is manual-only: never auto-selected by the orchestrator.
  return id !== 'oneforall' && id !== 'meta' && id !== 'selfmod';
}

/** Map a user-supplied agent string to a valid AgentId; defaults to 'auto'. */
export function normalizeAgent(agent?: string | null): AgentId {
  if (agent && typeof agent === 'string' && agent in AGENT_REGISTRY) return agent as AgentId;
  return 'auto';
}

/** Return the user's saved effort if valid, otherwise the agent default. */
export function effectiveEffort(agentId: AgentId, savedEffort: Effort | null): Effort {
  const valid: Effort[] = ['minimal', 'low', 'medium', 'high'];
  if (savedEffort && valid.includes(savedEffort)) return savedEffort;
  return AGENT_REGISTRY[agentId].effort;
}

/** Return the user's saved model order if valid, otherwise the agent chain. */
export function effectiveChain(agent: AgentId, order?: string[]): string[] {
  if (order && order.length > 0) {
    const valid = order.filter((k) => k in MODEL_BY_KEY);
    if (valid.length > 0) return valid;
  }
  return [...AGENT_REGISTRY[agent].chain];
}
