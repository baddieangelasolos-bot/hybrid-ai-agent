// Teamwork between agents. The Lead picks up to four specialists. "parallel": each works on its own part at the same
// time. "relay": they work in order and each one reads what the earlier ones wrote, so they can build on and correct it.
// Specialists answer in text with no tools, so a team run can never change anything.
import { tool } from 'ai';
import { z } from 'zod';
import { checkHandoff, maxLength, noSecrets, runGuardrails } from './guard';
import { DELEGATE_POLICY, DELEGATE_TARGETS, type DelegateHost } from './delegate';

export interface TeamNote { specialist: string; task: string; ok: boolean; answer: string }
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

export function makeTeamTool(host: DelegateHost) {
  let used = 0;
  return tool({
    description:
      'Put a team of specialists (coder, researcher, reasoner, writer, study, quick) on a big or many-sided request. mode "relay": in order, each reads the earlier answers (plan, then write, then review). mode "parallel": independent parts at once. They have no tools. Not for simple questions.',
    inputSchema: z.object({
      mode: z.enum(['relay', 'parallel']).default('relay'),
      members: z.array(z.object({ specialist: z.enum(DELEGATE_TARGETS), task: z.string().min(3).max(2000) })).min(1).max(4),
    }),
    execute: async ({ mode, members }) => {
      const room = 6 - used; // per request
      if (members.length > room) return { ok: false as const, error: 'The team limit for this request is reached. Answer with what you have.' };
      used += members.length;
      const notes: TeamNote[] = [];
      const work = async ({ specialist, task }: (typeof members)[number], earlier: TeamNote[]): Promise<TeamNote> => {
        const hand = checkHandoff({ ...DELEGATE_POLICY, maxPerTurn: 6 }, { count: 0, depth: 0 }, specialist);
        const guard = await runGuardrails(task, [maxLength(2000), noSecrets()]);
        if (!hand.ok || !guard.ok) return { specialist, task, ok: false, answer: (!hand.ok ? hand.reason : !guard.ok ? guard.reason : '') };
        const shared = earlier.filter((n) => n.ok).map((n) => '[' + n.specialist + ' wrote]\n' + clip(n.answer, 2000)).join('\n\n');
        try {
          const answer = (await host.run(specialist, shared ? task + '\n\nWork from your teammates (check it, do not just repeat it):\n' + shared : task)).trim();
          return { specialist, task, ok: !!answer, answer: clip(answer || 'Gave an empty answer.', 4000) };
        } catch (e) {
          return { specialist, task, ok: false, answer: 'Could not answer: ' + clip(e instanceof Error ? e.message : String(e), 200) };
        }
      };
      if (mode === 'parallel') notes.push(...(await Promise.all(members.map((m) => work(m, [])))));
      else for (const m of members) notes.push(await work(m, notes));
      return { ok: notes.some((n) => n.ok), mode, notes };
    },
  });
}
