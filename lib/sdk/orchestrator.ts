/**
 * Hybrid SDK Architecture
 * Combines 11 open-source SDKs on top of Vercel AI SDK:
 * 1. Vercel AI SDK - Core UI generation and streaming
 * 2. Mastra - Agent framework with memory and tools
 * 3. LangGraph - Stateful multi-agent workflows
 * 4. MCP SDK - Model Context Protocol connectors
 * 5. Google ADK - Agent development kit
 * 6. Claude Agent SDK - Anthropic agent orchestration
 * 7. OpenAI Agents SDK - OpenAI agent loops
 * 8. Eve - Eve agent framework
 * 9. Pydantic AI - Typed Python-style agents
 * 10. smolagents - Hugging Face lightweight agents
 * 11. CrewAI - Multi-agent role-based orchestration
 */

import { type AgentId } from '../agents';
import { buildFreeChain, freeOnlyPolicy } from '../free-only-router';
import { providerResilience } from '../provider-resilience';
import { MODEL_BY_KEY } from '../models';

export type SdkName =
  | 'vercel-ai'
  | 'mastra'
  | 'langgraph'
  | 'mcp'
  | 'google-adk'
  | 'claude-agent'
  | 'openai-agents'
  | 'eve'
  | 'pydantic-ai'
  | 'smolagents'
  | 'crewai';

export interface SdkConfig {
  name: SdkName;
  enabled: boolean;
  priority: number;
  config?: Record<string, unknown>;
}

export interface AgentCapability {
  sdk: SdkName;
  role: string;
  strengths: string[];
  limitations: string[];
}

/**
 * Hybrid SDK orchestrator that routes agent tasks to the best SDK
 * based on task type, free-only policy, and provider resilience.
 */
export class HybridSdkOrchestrator {
  private sdkConfigs: Map<SdkName, SdkConfig> = new Map();

  constructor() {
    // Initialize all 11 SDKs with default configs
    this.sdkConfigs.set('vercel-ai', { name: 'vercel-ai', enabled: true, priority: 1 });
    this.sdkConfigs.set('mastra', { name: 'mastra', enabled: true, priority: 2 });
    this.sdkConfigs.set('langgraph', { name: 'langgraph', enabled: true, priority: 3 });
    this.sdkConfigs.set('mcp', { name: 'mcp', enabled: true, priority: 4 });
    this.sdkConfigs.set('google-adk', { name: 'google-adk', enabled: true, priority: 5 });
    this.sdkConfigs.set('claude-agent', { name: 'claude-agent', enabled: true, priority: 6 });
    this.sdkConfigs.set('openai-agents', { name: 'openai-agents', enabled: true, priority: 7 });
    this.sdkConfigs.set('eve', { name: 'eve', enabled: true, priority: 8 });
    this.sdkConfigs.set('pydantic-ai', { name: 'pydantic-ai', enabled: true, priority: 9 });
    this.sdkConfigs.set('smolagents', { name: 'smolagents', enabled: true, priority: 10 });
    this.sdkConfigs.set('crewai', { name: 'crewai', enabled: true, priority: 11 });
  }

  /** Get all SDK configs ordered by priority. */
  getOrderedSdks(): SdkConfig[] {
    return [...this.sdkConfigs.values()].sort((a, b) => a.priority - b.priority);
  }

  /** Enable or disable an SDK. */
  setSdkEnabled(name: SdkName, enabled: boolean): void {
    const config = this.sdkConfigs.get(name);
    if (config) config.enabled = enabled;
  }

  /** Get SDK config. */
  getSdkConfig(name: SdkName): SdkConfig | undefined {
    return this.sdkConfigs.get(name);
  }

  /**
   * Get the best free model chain for an agent, ordered by provider resilience.
   */
  getAgentModelChain(agentId: AgentId): string[] {
    // Map agents to their preferred model types
    const agentModelKeys: Partial<Record<AgentId, string[]>> = {
      coder: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-4-hydrogen'],
      researcher: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'gemini:gemini-4-hydrogen', 'groq:openai/gpt-oss-120b'],
      expert: ['groq:openai/gpt-oss-120b', 'kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'gemini:gemini-3.8-flash'],
      planner: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-20b', 'gemini:gemini-3.5-flash-lite'],
      leader: ['groq:openai/gpt-oss-120b', 'kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'gemini:gemini-4-hydrogen'],
      meta: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-4-hydrogen'],
      selfmod: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-4-hydrogen'],
      vercel: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-4-hydrogen'],
      crawl: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:qwen/qwen3.8-27b', 'gemini:gemini-3.8-flash'],
      retriever: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-3.8-flash'],
      translator: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:qwen/qwen3.8-27b', 'gemini:gemini-3.8-flash'],
      study: ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-20b', 'gemini:gemini-3.1-flash-lite'],
      'oneforall': ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free', 'groq:openai/gpt-oss-120b', 'gemini:gemini-4-hydrogen'],
    };

    const preferredKeys = agentModelKeys[agentId] ?? ['kilo:nvidia/nemotron-3-ultra-550b-a55b:free'];
    return providerResilience.getFreeFallbackChain(preferredKeys);
  }

  /** Select the best SDK for a given agent type. */
  selectSdk(agentId: AgentId): SdkConfig {
    const sdkMap: Partial<Record<AgentId, SdkName>> = {
      coder: 'langgraph',
      researcher: 'vercel-ai',
      expert: 'mastra',
      planner: 'crewai',
      leader: 'vercel-ai',
      meta: 'mastra',
      selfmod: 'langgraph',
      vercel: 'vercel-ai',
      crawl: 'vercel-ai',
      retriever: 'vercel-ai',
      translator: 'vercel-ai',
      study: 'vercel-ai',
      'oneforall': 'crewai',
    };

    const sdkName = sdkMap[agentId] ?? 'vercel-ai';
    return this.sdkConfigs.get(sdkName) ?? this.sdkConfigs.get('vercel-ai')!;
  }

  /** Get agent capabilities per SDK. */
  getAgentCapabilities(): AgentCapability[] {
    return [
      {
        sdk: 'vercel-ai',
        role: 'UI generation, streaming, tool loops',
        strengths: ['React server components', 'Streaming UI', 'Tool calling', 'Free tier'],
        limitations: ['JavaScript/TypeScript only', 'UI-focused'],
      },
      {
        sdk: 'mastra',
        role: 'Agent framework with memory and tools',
        strengths: ['Memory', 'Tools', 'Observability', 'TypeScript'],
        limitations: ['Newer framework', 'Smaller ecosystem'],
      },
      {
        sdk: 'langgraph',
        role: 'Stateful multi-agent workflows',
        strengths: ['State machines', 'Cycles', 'Human-in-the-loop', 'Persistence'],
        limitations: ['Python-first', 'Complex setup'],
      },
      {
        sdk: 'mcp',
        role: 'Model Context Protocol connectors',
        strengths: ['Standard protocol', 'Server ecosystem', 'Tool discovery'],
        limitations: ['Requires MCP servers', 'Network latency'],
      },
      {
        sdk: 'google-adk',
        role: 'Agent development kit',
        strengths: ['Google integration', 'Multi-agent', 'Tool use'],
        limitations: ['Google ecosystem', 'API key required'],
      },
      {
        sdk: 'claude-agent',
        role: 'Anthropic agent orchestration',
        strengths: ['Claude models', 'Computer use', 'Tool use'],
        limitations: ['Anthropic dependency', 'Paid tier'],
      },
      {
        sdk: 'openai-agents',
        role: 'OpenAI agent loops',
        strengths: ['OpenAI models', 'Handoffs', 'Guardrails'],
        limitations: ['OpenAI dependency', 'Paid tier'],
      },
      {
        sdk: 'eve',
        role: 'Eve agent framework',
        strengths: ['Lightweight', 'Modular', 'TypeScript'],
        limitations: ['Smaller community'],
      },
      {
        sdk: 'pydantic-ai',
        role: 'Typed Python-style agents',
        strengths: ['Type safety', 'Pydantic validation', 'Structured output'],
        limitations: ['Python-first', 'Type overhead'],
      },
      {
        sdk: 'smolagents',
        role: 'Hugging Face lightweight agents',
        strengths: ['Lightweight', 'Open source', 'HF hub'],
        limitations: ['Limited features', 'Smaller ecosystem'],
      },
      {
        sdk: 'crewai',
        role: 'Multi-agent role-based orchestration',
        strengths: ['Role-based agents', 'Task delegation', 'Multi-agent'],
        limitations: ['Python-first', 'Complex orchestration'],
      },
    ];
  }
}

export const hybridSdkOrchestrator = new HybridSdkOrchestrator();
