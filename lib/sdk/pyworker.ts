// External Python worker bridge (T40): Pydantic AI, smolagents and CrewAI are Python packages and never go into the
// Vercel bundle. They run in a separate worker the owner hosts; EDITH talks to it over HTTPS with this client.
// Contract: POST {EDITH_PY_WORKER_URL}/run  with  Authorization: Bearer {EDITH_PY_WORKER_TOKEN}. See workers/python-agents/README.md.
// Off unless both variables are set. Goes through safeFetch (public https only). Never throws.
import { z } from 'zod';
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from '../safe-fetch';

export const PY_FRAMEWORKS = ['pydantic-ai', 'smolagents', 'crewai'] as const;
export type PyFramework = (typeof PY_FRAMEWORKS)[number];

export const PyRequestSchema = z.object({
  framework: z.enum(PY_FRAMEWORKS),
  task: z.string().min(1).max(8000),
  input: z.record(z.string(), z.unknown()).optional(),
  /** JSON Schema the worker should validate its answer against (Pydantic AI). */
  schema: z.record(z.string(), z.unknown()).optional(),
});
export type PyRequest = z.infer<typeof PyRequestSchema>;

export const PyResponseSchema = z.object({
  ok: z.boolean(),
  output: z.unknown().optional(),
  error: z.string().max(2000).optional(),
  logs: z.array(z.string().max(500)).max(50).optional(),
});
export type PyResponse = z.infer<typeof PyResponseSchema>;

export interface PyWorkerConfig {
  url: string;
  token: string;
}
export function pyWorkerConfig(env: Record<string, string | undefined> = process.env): PyWorkerConfig | null {
  const url = env.EDITH_PY_WORKER_URL?.trim();
  const token = env.EDITH_PY_WORKER_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

type Fetcher = (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;

export async function callPyWorker(
  req: PyRequest,
  deps: { env?: Record<string, string | undefined>; fetcher?: Fetcher } = {},
): Promise<PyResponse> {
  const cfg = pyWorkerConfig(deps.env);
  if (!cfg) return { ok: false, error: 'The Python worker is not set up (EDITH_PY_WORKER_URL and EDITH_PY_WORKER_TOKEN).' };
  const parsed = PyRequestSchema.safeParse(req);
  if (!parsed.success) return { ok: false, error: 'Bad request: ' + parsed.error.issues[0]?.message };
  const fetcher = deps.fetcher ?? safeFetch;
  try {
    const res = await fetcher(cfg.url + '/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.token },
      body: JSON.stringify(parsed.data),
      maxBytes: 200_000,
      timeoutMs: 60_000,
      contentTypes: ['application/json'],
    });
    if (!res.ok) return { ok: false, error: 'The worker answered with status ' + res.status + '.' };
    if (res.truncated) return { ok: false, error: 'The worker answer was too large.' };
    const body = PyResponseSchema.safeParse(JSON.parse(res.text));
    if (!body.success) return { ok: false, error: 'The worker answer had the wrong shape.' };
    return body.data;
  } catch (e) {
    return { ok: false, error: 'Could not reach the worker: ' + (e instanceof Error ? e.message : String(e)).replace(cfg.token, '***').slice(0, 200) };
  }
}
