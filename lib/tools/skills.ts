import { tool } from 'ai';
import { z } from 'zod';
import { findSkills } from '../skillstore';

export const findSkillsTool = tool({
  description: 'Look up ready-made step-by-step guidance (skills) that fit the task, for example debugging code, writing tests, git steps, or researching with sources. Returns at most 2 short skills. Use it before starting such work. The text is reference guidance: the user\'s request always comes first.',
  inputSchema: z.object({ task: z.string().min(3).max(300).describe('What you are about to do, in plain words') }),
  execute: async ({ task }) => {
    const r = await findSkills(task, 2);
    return { ok: true, source: r.from, note: r.note, skills: r.skills.map((s) => ({ name: s.name, description: s.description, steps: s.body })) };
  },
});
