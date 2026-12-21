// Server-side host for the Delegate tool: runs a specialist as a plain, tool-less text consult on its own model chain.
import { generateText } from 'ai';
import { AGENTS, effectiveEffort, type AgentId } from '../agents';
import { createFailoverModel, getChain } from '../failover';
import { MODEL_BY_KEY } from '../models';
import type { DelegateHost } from './delegate';

type ChainReq = Parameters<typeof getChain>[0];

export function chatDelegateHost(ctx: { disabled: string[]; local: ChainReq['local']; rotation: number; chains?: Record<string, unknown> }): DelegateHost {
  return {
    async run(agent: AgentId, task: string) {
      const def = AGENTS[agent];
      const saved = ctx.chains?.[agent];
      const order = Array.isArray(saved) ? (saved as unknown[]).filter((k): k is string => typeof k === 'string' && k in MODEL_BY_KEY).slice(0, 20) : undefined;
      const chain = getChain({ agent, disabled: ctx.disabled, local: ctx.local, vision: false, docs: false, tools: false, estTokens: Math.ceil(task.length / 3.2) + 1500, rotation: ctx.rotation, order });
      if (chain.nodes.length === 0) throw new Error('no model is available for ' + def.name);
      const model = createFailoverModel(chain.nodes, { effort: effectiveEffort(agent, null), ttftMs: def.ttftMs });
      const r = await generateText({
        model,
        system: def.prompt + '\n\nThe Lead Orchestrator consulted you for one part of a larger request. Answer that part directly and completely. You have no tools in this consult, so do not say you will run anything.',
        prompt: task,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(60_000),
      });
      return r.text;
    },
  };
}
