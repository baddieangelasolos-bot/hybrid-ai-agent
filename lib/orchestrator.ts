import { buildToolsFor } from './tools';
import { getAgent, listAgents, canRouteTo } from './agents';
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

    const agentDef = getAgent(this.agentId as any);
    const tools = buildToolsFor({
      agentId: this.agentId as any,
      askAll: agentDef.askAll ?? false,
    });

    // ... orchestration logic using tools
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
}
