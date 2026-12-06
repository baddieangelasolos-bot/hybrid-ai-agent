import { tool } from 'ai';
import { z } from 'zod';
import { applyBoardOp, BOARD_MAX } from '../board';
import { redactSecrets } from '../security';

/**
 * The whiteboard lives on the user's device (and their Drive). The app sends its text with each request; a write
 * returns the operation, and the app applies it to the user's current text, so the user's own edits are never overwritten blindly.
 */
export function makeBoardTools(initial: string) {
  let cur = (initial ?? '').slice(0, BOARD_MAX);

  const whiteboardRead = tool({
    description: 'Reads the user\'s whiteboard: a shared note where the user keeps instructions, preferences and plans for you. Read it when the user mentions it or when standing instructions could matter.',
    inputSchema: z.object({}),
    execute: async () => ({ ok: true, chars: cur.length, text: cur }),
  });

  const whiteboardWrite = tool({
    description: 'Changes the whiteboard. op "append" adds a new block at the end, "edit" replaces one exact piece of text (find -> replace), "replace" rewrites everything (only when asked). Keep it short and tidy. Never write secrets or passwords.',
    inputSchema: z.object({
      op: z.enum(['append', 'edit', 'replace']),
      text: z.string().max(BOARD_MAX).optional(),
      find: z.string().max(BOARD_MAX).optional(),
      replace: z.string().max(BOARD_MAX).optional(),
    }),
    execute: async (i) => {
      const op = i.op === 'edit' ? ({ op: 'edit', find: i.find ?? '', replace: redactSecrets(i.replace ?? '') } as const) : ({ op: i.op, text: redactSecrets(i.text ?? '') } as const);
      const r = applyBoardOp(cur, op);
      if (!r.ok) return { ok: false, error: r.error };
      cur = r.text;
      return { ok: true, ...op, chars: cur.length };
    },
  });

  return { whiteboardRead, whiteboardWrite };
}
