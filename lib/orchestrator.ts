import { buildToolsFor } from './tools';
import { getAgent, listAgents, canRouteTo, AgentId } from './agents';
import { requireAuth } from './auth';

interface OrchestratorOpts {
  agentId?: string;
  userId: string;
}

export class Orchestrator {
  private agentId: string;
  private userId: string;

  constructor(opts: OrchestratorOpts) {
    this.agentId = opts.agentId ?? 'auto';
    this.userId = opts.userId;
  }

  async run(messages: any[]) {
    requireAuth({ userId: this.userId });

    const agentDef = getAgent(this.agentId as AgentId);
    const tools = buildToolsFor({
      agentId: this.agentId as AgentId,
      askAll: agentDef.askAll ?? false,
    });

    return {
      agent: agentDef,
      tools: tools.map((t) => t.name),
      requiresApproval: agentDef.askAll ?? false,
    };
  }
}

export function getAvailableAgents(userId: string) {
  requireAuth({ userId });
  return listAgents().map((a) => ({
    ...a,
    autoSelectable: canRouteTo(a.id),
  }));
}

export function isAutoSelectable(agentId: string): boolean {
  return canRouteTo(agentId as AgentId);
}

/**
 * Minimal plan shape consumed by app/api/chat/route.ts.
 * Returns an empty toolset and zero base tokens so routing and history
 * preparation can proceed without a full planning layer.
 */
export function planAgent(options: any) {
  return {
    toolset: { activeNames: [] as string[] },
    baseTokens: 0,
  };
}

/**
 * Minimal agent adapter consumed by app/api/chat/route.ts.
 * Returns the model directly so createAgentUIStreamResponse can use it.
 */
export function instantiateAgent(plan: any, model: any) {
  return model;
}
