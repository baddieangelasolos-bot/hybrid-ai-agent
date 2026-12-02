import { passwordConfigured } from './auth';
import { buildToolsFor } from './tools';
import { canRouteTo, getAgent, listAgents, type AgentId } from './agents';

interface OrchestratorOpts {
  agentId?: string;
  userId: string;
}

const AGENT_IDS: readonly string[] = ['auto', 'coder', 'expert', 'leader', 'meta', 'planner', 'oneforall', 'study', 'crawl', 'retriever', 'selfmod', 'vercel', 'translator', 'image-gen'];

/**
 * Small planning helper used by tooling. Authentication is enforced at the API-route
 * boundary (requireAuth in each route), never inside this class: it does not see the
 * raw Request and cannot check cookies or headers.
 */
export class Orchestrator {
  private agentId: AgentId;
  readonly userId: string;

  constructor(opts: OrchestratorOpts) {
    this.agentId = (opts.agentId && AGENT_IDS.includes(opts.agentId) ? opts.agentId : 'auto') as AgentId;
    this.userId = opts.userId;
  }

  run() {
    if (!passwordConfigured()) throw new Error('APP_PASSWORD is not configured; agents are unavailable.');
    const agentDef = getAgent(this.agentId);
    const tools = buildToolsFor({ agentId: this.agentId, askAll: agentDef.askAll ?? false });
    return {
      agent: agentDef,
      tools: tools.map((t) => t.name),
      requiresApproval: agentDef.askAll ?? false,
    };
  }
}

/** Agent list for UI pickers; autoSelectable mirrors the router's rules. */
export function getAvailableAgents(userId: string) {
  if (!passwordConfigured()) throw new Error('APP_PASSWORD is not configured; agents are unavailable.');
  void userId;
  return listAgents().map((a) => ({
    ...a,
    autoSelectable: canRouteTo(a.id),
  }));
}

export function isAutoSelectable(agentId: string): boolean {
  return canRouteTo(agentId as AgentId);
}

/**
 * Enhanced plan shape that includes the skill prompt.
 */
export function planAgent(options: { skill?: { prompt?: string } | null; [key: string]: unknown }) {
  const prompt = options.skill?.prompt;
  const skillPrompt = prompt ? `\n\nActive Skill Instructions:\n${prompt}` : '';
  return {
    toolset: { activeNames: [] as string[] },
    baseTokens: skillPrompt.length,
    skillPrompt,
  };
}

/**
 * Minimal agent adapter.
 */
export function instantiateAgent(_plan: unknown, model: unknown) {
  return model;
}
