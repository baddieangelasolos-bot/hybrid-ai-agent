// The Delegate tool (T40, old plan Phase 5 "Lead delegates to specialists"). The Lead Orchestrator may consult a
// specialist for one part of a request. The specialist answers in text with NO tools (no writes, no connectors), so a
// consult is always safe. Limits: 2 consults per request, no hand-off chains, a secret never goes out in the task.
import { tool } from 'ai';
import { z } from 'zod';
import type { AgentId } from '../agents';
import { checkHandoff, maxLength, noSecrets, runGuardrails, type HandoffPolicy } from './guard';

export const DELEGATE_TARGETS = ['coder', 'researcher', 'reasoner', 'writer', 'study', 'quick'] as const satisfies readonly AgentId[];
export const DELEGATE_POLICY: HandoffPolicy = { allowed: [...DELEGATE_TARGETS], maxPerTurn: 2, maxDepth: 1 };

/** Runs one specialist consult and returns its text. Supplied by the chat route (it knows the model chains). */
export interface DelegateHost {
  run: (agent: AgentId, task: string) => Promise<string>;
}

/**
 * The Delegate tool adds about 180 tokens and narrows the Lead's model chain to models with tool support, so it is only
 * offered when the request clearly has several parts. Plain chat keeps the old, lighter setup.
 */
export function wantsDelegation(text: string): boolean {
  const t = text.trim();
  if (t.length >= 300) return true;
  return /\b(and then|after that|as well as|compare|versus|pros and cons|research and|write and|code and|plan and|first .{3,80} then)\b/i.test(t);
}

export function makeDelegateTool(host: DelegateHost, policy: HandoffPolicy = DELEGATE_POLICY) {
  let count = 0;
  return tool({
    description:
      'Ask one specialist (coder, researcher, reasoner, writer, study, quick) to do ONE part of the request and give you its answer as text. The specialist has no tools. Use only when the request has clearly different parts; never for simple answers.',
    inputSchema: z.object({
      specialist: z.enum(DELEGATE_TARGETS),
      task: z.string().min(3).max(2000).describe('Everything the specialist needs, written so it can be understood alone.'),
    }),
    execute: async ({ specialist, task }) => {
      const hand = checkHandoff(policy, { count, depth: 0 }, specialist);
      if (!hand.ok) return { ok: false as const, error: hand.reason };
      const guard = await runGuardrails(task, [maxLength(2000), noSecrets()]);
      if (!guard.ok) return { ok: false as const, error: guard.reason };
      count += 1;
      try {
        const answer = (await host.run(specialist, task)).trim();
        return answer ? { ok: true as const, specialist, answer: answer.slice(0, 6000) } : { ok: false as const, error: 'The specialist gave an empty answer.' };
      } catch (e) {
        return { ok: false as const, error: 'The specialist could not answer: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200) };
      }
    },
  });
}
