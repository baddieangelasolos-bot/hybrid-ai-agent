import { tool } from 'ai';
import { z } from 'zod';
import { evaluate } from '../calc';

const validZone = (z?: string): string | null => {
  if (!z) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return z;
  } catch {
    return null;
  }
};
export const cleanZone = validZone;

/** Small everyday tools. `tz` is the user's own time zone, sent by the app. */
export function makeUtilityTools(tz?: string) {
  const home = validZone(tz) ?? 'UTC';

  const calculate = tool({
    description: 'Exact calculator. Use it for any arithmetic you are not certain about. Supports + - * / % ^ ( ), factorial !, constants pi e, and functions sqrt cbrt abs sin cos tan asin acos atan atan2 ln log(base 10) log2 exp floor ceil round trunc min max hypot pow mod deg rad fact. Trig works in radians: use rad(30) for degrees.',
    inputSchema: z.object({ expression: z.string().min(1).max(300) }),
    execute: async ({ expression }) => {
      try {
        return { ok: true, expression, result: evaluate(expression) };
      } catch (e) {
        return { ok: false, expression, error: e instanceof Error ? e.message : 'Could not calculate that.' };
      }
    },
  });

  const currentTime = tool({
    description: 'Gets the real current date and time. Use it instead of guessing. Defaults to the user\'s own time zone; pass an IANA zone like Asia/Dhaka or America/New_York for another place.',
    inputSchema: z.object({ timeZone: z.string().max(60).optional() }),
    execute: async ({ timeZone }) => {
      const asked = timeZone ? validZone(timeZone) : null;
      if (timeZone && !asked) return { ok: false, error: '"' + timeZone + '" is not a known time zone. Use a name like Asia/Dhaka.' };
      const zone = asked ?? home;
      const now = new Date();
      return {
        ok: true,
        timeZone: zone,
        text: new Intl.DateTimeFormat('en-GB', { timeZone: zone, dateStyle: 'full', timeStyle: 'long' }).format(now),
        iso: now.toISOString(),
        unix: Math.floor(now.getTime() / 1000),
      };
    },
  });

  const todoWrite = tool({
    description: 'Shows the user a to-do plan for a multi-step job and keeps it up to date. Send the WHOLE list every time with each item\'s status. Use it for tasks with 3 or more steps.',
    inputSchema: z.object({
      items: z.array(z.object({ text: z.string().min(1).max(200), status: z.enum(['pending', 'in_progress', 'done']) })).min(1).max(20),
    }),
    execute: async ({ items }) => ({ ok: true, items, done: items.filter((i) => i.status === 'done').length, total: items.length }),
  });

  const copyToClipboard = tool({
    description: 'Shows the user a card with a Copy button for text they will want to paste elsewhere (a command, a message, a code block). You cannot copy by yourself; the user taps Copy.',
    inputSchema: z.object({ text: z.string().min(1).max(20000), label: z.string().max(60).optional() }),
    execute: async ({ text, label }) => ({ ok: true, text, label: label ?? 'Text to copy' }),
  });

  const notifyUser = tool({
    description: 'Pops up a short notice (200 characters) on the user\'s screen. Use it only for something the user asked to be told about, like "tell me when you are done".',
    inputSchema: z.object({ message: z.string().min(1).max(200) }),
    execute: async ({ message }) => ({ ok: true, message }),
  });

  return { calculate, currentTime, todoWrite, copyToClipboard, notifyUser };
}
