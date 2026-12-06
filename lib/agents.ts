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
  | 'image-gen';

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
    icon: 'Zap',
    chain: ['kilo:kilo-auto/free', 'gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
  },
  coder: {
    id: 'coder',
    name: 'Coder',
    tagline: 'Write, refactor, and debug code',
    hue: 'blue',
    icon: 'Code2',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Brain',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Users',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Sparkles',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'List',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Shield',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'BookOpen',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Globe',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Search',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Edit3',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Cloud',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Languages',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    icon: 'Image',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'low',
    ttftMs: 3000,
    maxSteps: 2,
    tools: ['image', 'web'],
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
  if (agent && typeof agent === 'string' && agent in AGENT_REGISTRY) return agent;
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
