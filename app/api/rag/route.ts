import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { ragSystem } from '@/lib/rag/system';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const source = searchParams.get('source');
  const tag = searchParams.get('tag');
  const stats = searchParams.get('stats') === 'true';

  if (stats) {
    return json({ ok: true, stats: ragSystem.getStats() });
  }

  const chunks = ragSystem.listChunks(source ? { source, tag: tag || undefined } : tag ? { tag } : undefined);
  return json({ ok: true, chunks });
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { text?: string; source?: string; sourceId?: string; tags?: string[]; embedding?: number[] };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.text || !body.source) {
    return json({ ok: false, code: 'bad-request', message: 'text and source are required.' }, 400);
  }

  const chunk = ragSystem.addChunk(body.text, body.source, body.sourceId, body.tags ?? [], body.embedding);
  return json({ ok: true, chunk });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { chunkId?: string; source?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.chunkId) {
    const removed = ragSystem.removeChunk(body.chunkId);
    return json({ ok: true, removed, chunkId: body.chunkId });
  }

  if (body.source) {
    const count = ragSystem.removeSource(body.source);
    return json({ ok: true, removed: count, source: body.source });
  }

  return json({ ok: false, code: 'bad-request', message: 'chunkId or source is required.' }, 400);
}
