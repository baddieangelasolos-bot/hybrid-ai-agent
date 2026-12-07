import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { ragSystem } from '@/lib/rag/system';
import { generateEmbedding } from '@/lib/rag/embeddings';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { 
    text?: string; 
    source?: string; 
    sourceId?: string; 
    tags?: string[]; 
    generateEmbedding?: boolean;
    chunks?: { text: string; source: string; sourceId?: string; tags?: string[] }[];
  };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  // Bulk add chunks
  if (body.chunks && Array.isArray(body.chunks)) {
    const results = [];
    for (const chunk of body.chunks) {
      let embedding: number[] | undefined;
      if (body.generateEmbedding && chunk.text) {
        try {
          embedding = await generateEmbedding(chunk.text);
        } catch (e) {
          console.warn('Failed to generate embedding:', e);
        }
      }
      const result = await ragSystem.addChunk(
        chunk.text,
        chunk.source,
        chunk.sourceId,
        chunk.tags ?? [],
        embedding
      );
      results.push(result);
    }
    return json({ ok: true, chunks: results });
  }

  // Single chunk
  if (!body.text || !body.source) {
    return json({ ok: false, code: 'bad-request', message: 'text and source are required.' }, 400);
  }

  let embedding: number[] | undefined;
  if (body.generateEmbedding && body.text) {
    try {
      embedding = await generateEmbedding(body.text);
    } catch (e) {
      console.warn('Failed to generate embedding:', e);
    }
  }

  const chunk = await ragSystem.addChunk(
    body.text,
    body.source,
    body.sourceId,
    body.tags ?? [],
    embedding
  );

  return json({ ok: true, chunk });
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');
  const chunkId = searchParams.get('chunkId');
  const source = searchParams.get('source');
  const tag = searchParams.get('tag');
  const limit = parseInt(searchParams.get('limit') ?? '5', 10);
  const minScore = parseFloat(searchParams.get('minScore') ?? '0.3');

  // Get stats
  if (action === 'stats') {
    const stats = await ragSystem.getStats();
    return json({ ok: true, stats });
  }

  // Get single chunk
  if (chunkId) {
    const chunk = await ragSystem.getChunk(chunkId);
    if (!chunk) {
      return json({ ok: false, code: 'not-found', message: 'Chunk not found.' }, 404);
    }
    return json({ ok: true, chunk });
  }

  // Semantic search
  if (action === 'search') {
    const query = searchParams.get('query');
    if (!query) {
      return json({ ok: false, code: 'bad-request', message: 'query is required for search.' }, 400);
    }

    let embedding: number[];
    try {
      embedding = await generateEmbedding(query);
    } catch (e) {
      return json({ ok: false, code: 'embedding-error', message: 'Failed to generate query embedding.' }, 500);
    }

    const results = await ragSystem.search(embedding, limit, minScore);
    return json({ ok: true, results });
  }

  // Keyword search
  if (action === 'keyword-search') {
    const query = searchParams.get('query');
    if (!query) {
      return json({ ok: false, code: 'bad-request', message: 'query is required for keyword search.' }, 400);
    }
    const results = await ragSystem.keywordSearch(query, limit);
    return json({ ok: true, results });
  }

  // List chunks with optional filters
  const filter: { source?: string; tag?: string } = {};
  if (source) filter.source = source;
  if (tag) filter.tag = tag;
  const chunks = await ragSystem.listChunks(filter);
  return json({ ok: true, chunks: chunks.slice(0, limit) });
}

export async function PATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { chunkId?: string; embedding?: number[] };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.chunkId) {
    return json({ ok: false, code: 'bad-request', message: 'chunkId is required.' }, 400);
  }

  if (body.embedding) {
    await ragSystem.setEmbedding(body.chunkId, body.embedding);
    return json({ ok: true });
  }

  return json({ ok: false, code: 'bad-request', message: 'embedding is required.' }, 400);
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
    const removed = await ragSystem.removeChunk(body.chunkId);
    return json({ ok: true, removed });
  }

  if (body.source) {
    const count = await ragSystem.removeSource(body.source);
    return json({ ok: true, removed: count });
  }

  return json({ ok: false, code: 'bad-request', message: 'chunkId or source is required.' }, 400);
}