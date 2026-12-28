// Teamwork between agents. The Lead picks up to four specialists. "parallel": each works on its own part at the same
// time. "relay": they work in order and each one reads what the earlier ones wrote, so they can build on and correct it.
// Specialists answer in text with no tools, so a team run can never change anything.
import { tool } from 'ai';
import { z } from 'zod';
import { checkHandoff, maxLength, noSecrets, runGuardrails } from './guard';
import { DELEGATE_POLICY, DELEGATE_TARGETS, type DelegateHost } from './delegate';

/** One member, and the whole team, must finish in time: the server request itself ends after 5 minutes. */
const MEMBER_MS = 60_000;
const TEAM_MS = 150_000;
const within = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('took too long')), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
  });

export interface TeamNote { specialist: string; task: string; ok: boolean; answer: string }
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

export function makeTeamTool(host: DelegateHost) {
  let used = 0;
  return tool({
    description:
      'Put a team of specialists (coder, researcher, reasoner, writer, study, quick) on a big or many-sided request. mode "relay": in order, each reads the earlier answers (plan, then write, then review). mode "parallel": independent parts at once. They have no tools and give SHORT notes (plan, advice, review), never whole files: YOU write the files yourself afterwards with renderMultiFileWorkspace. Call it once, with 2 or 3 members. Not for simple questions.',
    inputSchema: z.object({
      mode: z.enum(['relay', 'parallel']).default('relay'),
      members: z.array(z.object({ specialist: z.enum(DELEGATE_TARGETS), task: z.string().min(3).max(2000) })).min(1).max(4),
    }),
    execute: async ({ mode, members }) => {
      const room = 4 - used; // per request
      if (members.length > room) return { ok: false as const, error: 'The team limit for this request is reached. Answer with what you have.' };
      used += members.length;
      const end = Date.now() + TEAM_MS;
      const notes: TeamNote[] = [];
      const work = async ({ specialist, task }: (typeof members)[number], earlier: TeamNote[]): Promise<TeamNote> => {
        const hand = checkHandoff({ ...DELEGATE_POLICY, maxPerTurn: 6 }, { count: 0, depth: 0 }, specialist);
        const guard = await runGuardrails(task, [maxLength(2000), noSecrets()]);
        if (!hand.ok || !guard.ok) return { specialist, task, ok: false, answer: (!hand.ok ? hand.reason : !guard.ok ? guard.reason : '') };
        // long answers are what made members time out
        const brief = task + '\n\nReply in under 200 words. Notes only: no full files or long code.';
        const shared = earlier.filter((n) => n.ok).map((n) => '[' + n.specialist + ' wrote]\n' + clip(n.answer, 2000)).join('\n\n');
        try {
          const left = end - Date.now();
          if (left < 5_000) return { specialist, task, ok: false, answer: 'Skipped: the team ran out of time.' };
          const answer = (await within(host.run(specialist, shared ? brief + '\n\nWork from your teammates (check it, do not just repeat it):\n' + shared : brief), Math.min(MEMBER_MS, left))).trim();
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
