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

  async run(messages: any[], req?: Request) {
    if (req) {
      const denied = requireAuth(req);
      if (denied) throw denied;
    }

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

export function getAvailableAgents() {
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
export function planAgent(options: any) {
  const skillPrompt = options.skill?.prompt ? `\n\nActive Skill Instructions:\n${options.skill.prompt}` : '';
  return {
    toolset: { activeNames: [] as string[] },
    baseTokens: skillPrompt.length,
    skillPrompt,
  };
}

/**
 * Minimal agent adapter.
 */
export function instantiateAgent(plan: any, model: any) {
  return model;
}
