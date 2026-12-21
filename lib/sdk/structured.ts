// Schema-validated output with retries (T40): the Pydantic AI pattern, with Zod. The caller supplies `ask`, which
// returns the model's text; on a bad answer it is called again with the exact problems so the model can fix them.
import type { z } from 'zod';

export type Validated<T> = { ok: true; value: T; attempts: number } | { ok: false; error: string; attempts: number };

/** Pulls the first JSON object or array out of text (handles ```json fences and chatter around it). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(body);
  } catch {
    /* fall through to a scan */
  }
  const open = body.search(/[{[]/);
  if (open < 0) throw new Error('No JSON found');
  const closeCh = body[open] === '{' ? '}' : ']';
  for (let end = body.lastIndexOf(closeCh); end > open; end = body.lastIndexOf(closeCh, end - 1)) {
    try {
      return JSON.parse(body.slice(open, end + 1));
    } catch {
      /* try a shorter slice */
    }
  }
  throw new Error('No valid JSON found');
}

export async function generateValidated<T>(opts: {
  schema: z.ZodType<T>;
  ask: (attempt: number, feedback: string | null) => Promise<string>;
  maxAttempts?: number;
}): Promise<Validated<T>> {
  const max = Math.max(1, Math.min(opts.maxAttempts ?? 3, 5));
  let feedback: string | null = null;
  for (let attempt = 1; attempt <= max; attempt++) {
    let text: string;
    try {
      text = await opts.ask(attempt, feedback);
    } catch (e) {
      return { ok: false, error: 'The model call failed: ' + (e instanceof Error ? e.message : String(e)).slice(0, 200), attempts: attempt };
    }
    try {
      const parsed = opts.schema.safeParse(extractJson(text));
      if (parsed.success) return { ok: true, value: parsed.data, attempts: attempt };
      feedback = parsed.error.issues.slice(0, 6).map((i) => (i.path.length ? i.path.join('.') + ': ' : '') + i.message).join('; ');
    } catch (e) {
      feedback = e instanceof Error ? e.message : 'Not valid JSON';
    }
  }
  return { ok: false, error: 'Still invalid after ' + max + ' tries: ' + (feedback ?? 'unknown problem'), attempts: max };
}
