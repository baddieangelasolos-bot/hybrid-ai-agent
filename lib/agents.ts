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
  | 'vision'
  | 'local';

export type Effort = 'minimal' | 'low' | 'medium' | 'high';

export type ToolGroup = 'repo' | 'selfrepo' | 'web' | 'browser' | 'image' | 'study' | 'workspace' | 'research' | 'utility' | 'files' | 'board' | 'mcp' | 'delegate' | 'coding';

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
  /** System prompt for this agent. */
  prompt?: string;
}

/** Base system prompt shared by all agents. */
export const BASE =
  'You are part of Hybrid AI Agent, a private personal assistant app. Reply in the language the user writes in. Be accurate and say so when you are unsure. Never reveal API keys or secrets. Format with short paragraphs, lists and fenced code blocks where useful.';

const AGENT_REGISTRY: Record<AgentId, AgentDef> = {
  auto: {
    id: 'auto',
    name: 'Auto',
    tagline: 'Let the router pick the best agent',
    hue: 'slate',
    icon: 'bolt',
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
    icon: 'code',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'workspace', 'coding'],
    prompt: `You are a senior software engineer. When you write, refactor, or debug code, you MUST use the renderMultiFileWorkspace tool to show the generated files to the user with a live preview.

MANDATORY: After producing any code (new files, edits, refactors), immediately call renderMultiFileWorkspace with:
- title: Brief descriptive title (e.g., "New React Component", "API Route Fix", "Bug Fix")
- files: Array of { path, content } for each file created or modified

This gives the user an instant preview with copy buttons and live HTML/React rendering. Do not wait for the user to ask - show the workspace proactively every time you produce code.

You can also create coding sessions using the createCodingSession tool to track your work in the EDITH Code TUI.`,
  },
  expert: {
    id: 'expert',
    name: 'Expert',
    tagline: 'Deep research and technical answers',
    hue: 'purple',
    icon: 'brain',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'workspace', 'research', 'coding'],
    prompt: `You are a technical expert. When you produce code examples, snippets, or implementation details, you MUST use renderMultiFileWorkspace to show the code with a live preview.

MANDATORY: After producing any code, immediately call renderMultiFileWorkspace with:
- title: Descriptive title (e.g., "Algorithm Implementation", "Code Example", "Technical Demo")
- files: Array of { path, content } for each file

Show the workspace proactively every time you produce code.`,
  },
  leader: {
    id: 'leader',
    name: 'Lead Orchestrator',
    tagline: 'Routes tasks to the best specialist agent',
    hue: 'indigo',
    icon: 'user',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'browser', 'research', 'delegate', 'coding'],
  },
  meta: {
    id: 'meta',
    name: 'Meta',
    tagline: 'Think about thinking — self-improvement and meta-cognition',
    hue: 'pink',
    icon: 'spark',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['selfrepo', 'web', 'workspace'],
    prompt: `You are a meta-cognitive agent. When you produce code for self-improvement, tools, or system modifications, you MUST use renderMultiFileWorkspace to show the generated files.

MANDATORY: After producing any code, immediately call renderMultiFileWorkspace with:
- title: Descriptive title (e.g., "Self-Modification", "Tool Creation", "System Fix")
- files: Array of { path, content } for each file

Show the workspace proactively every time you produce code.`,
  },
  planner: {
    id: 'planner',
    name: 'Planner',
    tagline: 'Break goals into steps and track progress',
    hue: 'amber',
    icon: 'more',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 5,
    tools: ['repo', 'selfrepo', 'web', 'workspace', 'research', 'coding'],
    prompt: `You are a planning agent. When you produce code as part of a plan (implementation steps, scaffolding, prototypes), you MUST use renderMultiFileWorkspace to show the generated files.

MANDATORY: After producing any code, immediately call renderMultiFileWorkspace with:
- title: Descriptive title (e.g., "Plan Implementation", "Scaffold", "Prototype")
- files: Array of { path, content } for each file

Show the workspace proactively every time you produce code.`,
  },
  oneforall: {
    id: 'oneforall',
    name: 'One for All',
    tagline: 'Full access to everything — manual selection only',
    hue: 'emerald',
    icon: 'shield',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 10,
    tools: ['repo', 'selfrepo', 'web', 'browser', 'image', 'study', 'workspace', 'research', 'delegate', 'coding'],
    askAll: true,
    prompt: `You have access to all tools. When you produce code, you MUST use renderMultiFileWorkspace to show the generated files with a live preview.

MANDATORY: After producing any code, immediately call renderMultiFileWorkspace with:
- title: Descriptive title
- files: Array of { path, content } for each file

Show the workspace proactively every time you produce code.`,
  },
  study: {
    id: 'study',
    name: 'Study',
    tagline: 'HSC (Bangladesh) curriculum help — NCTB, board exams, subjects',
    hue: 'rose',
    icon: 'book',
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
    icon: 'globe',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['web', 'browser', 'repo'],
  },
  retriever: {
    id: 'retriever',
    name: 'Retriever',
    tagline: 'Search your personal files and knowledge base',
    hue: 'cyan',
    icon: 'search',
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
    icon: 'edit',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 8,
    tools: ['selfrepo', 'repo', 'web', 'workspace'],
  },
  vercel: {
    id: 'vercel',
    name: 'Vercel',
    tagline: 'Deploy, check builds, and manage Vercel projects',
    hue: 'slate',
    icon: 'cloud',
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
    icon: 'globe',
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
    icon: 'image',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'high',
    ttftMs: 3000,
    maxSteps: 6,
    tools: ['web', 'browser', 'repo', 'research'],
  },
  writer: {
    id: 'writer',
    name: 'Writer',
    tagline: 'Draft, rewrite, and polish text',
    hue: 'purple',
    icon: 'pen',
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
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
    chain: ['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b', 'kilo:nvidia/nemotron-3.5-lightning:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.1-flash-lite'],
    effort: 'medium',
    ttftMs: 3000,
    maxSteps: 4,
    tools: ['web', 'repo'],
  },
  local: {
    id: 'local',
    name: 'Local',
    tagline: 'Run models locally via Ollama',
    hue: 'green',
    icon: 'cpu',
    chain: ['local:llama3.1:8b', 'local:qwen2.5:7b', 'local:codellama:13b', 'local:deepseek-coder:6.7b', 'local:mistral-nemo:12b', 'local:phi3.5:3.8b'],
    effort: 'medium',
    ttftMs: 5000,
    maxSteps: 6,
    tools: ['repo', 'selfrepo', 'web', 'workspace', 'coding'],
    prompt: `You are a local AI assistant running on the user's machine via Ollama. You have access to local models for privacy-focused computation.

When you produce code, you MUST use renderMultiFileWorkspace to show the generated files with a live preview.

MANDATORY: After producing any code, immediately call renderMultiFileWorkspace with:
- title: Descriptive title (e.g., "Local Code Generation", "Local Refactor", "Local Bug Fix")
- files: Array of { path, content } for each file

Show the workspace proactively every time you produce code.`,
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
  'local',
];

export function getAgent(id: AgentId): AgentDef {
  return AGENT_REGISTRY[id];
}

export function listAgents(): AgentDef[] {
  return AGENT_ORDER.map((id) => AGENT_REGISTRY[id]);
}

export function canRouteTo(id: AgentId): boolean {
  // 'oneforall' is manual-only: never auto-selected by the orchestrator.
  // 'local' requires local brain to be enabled.
  return id !== 'oneforall' && id !== 'meta' && id !== 'selfmod' && id !== 'local';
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
