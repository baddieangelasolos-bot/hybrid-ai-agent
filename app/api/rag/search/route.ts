import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { ragSystem } from '@/lib/rag/system';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { query?: string; embedding?: number[]; limit?: number; minScore?: number };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const limit = body.limit ?? 5;
  const minScore = body.minScore ?? 0.3;

  if (body.embedding) {
    const results = ragSystem.search(body.embedding, limit, minScore);
    return json({ ok: true, results, method: 'semantic' });
  }

  if (body.query) {
    const results = ragSystem.keywordSearch(body.query, limit);
    return json({ ok: true, results, method: 'keyword' });
  }

  return json({ ok: false, code: 'bad-request', message: 'embedding or query is required.' }, 400);
}
