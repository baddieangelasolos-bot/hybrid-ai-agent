import { requireAuth } from '@/lib/auth';
import { errMsg, json, sse } from '@/lib/http';
import {
  initializeNativeRag,
  ingestAndIndex,
  ingestMultipleAndIndex,
  searchNative,
  generateNative,
  streamGenerateNative,
  deleteDocument,
  clearCollection,
  getCollectionStats,
  NativeRagConfig,
  IngestionOptions,
  RetrievalResult,
  SynthesisResult,
  Citation,
} from '@/lib/rag';
import { getVectorStoreRecords, getVectorStoreSources } from '@/lib/rag/vector-store';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface IngestRequest {
  files: Array<{
    filename: string;
    content: string;
  }>;
  options?: IngestionOptions;
  collectionName?: string;
}

interface SearchRequest {
  query: string;
  topK?: number;
  filters?: Record<string, unknown>;
  collections?: string[];
  useAgentic?: boolean;
  useReranker?: boolean;
}

interface GenerateRequest {
  query: string;
  topK?: number;
  filters?: Record<string, unknown>;
  collections?: string[];
  useAgentic?: boolean;
  stream?: boolean;
}

interface ConfigRequest {
  config?: Partial<NativeRagConfig>;
}

function parseBase64File(base64: string): Buffer {
  const matches = base64.match(/^data:([^;]+);base64,(.+)$/);
  if (matches) {
    return Buffer.from(matches[2], 'base64');
  }
  return Buffer.from(base64, 'base64');
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const action = body.action as string;
    const url = new URL(req.url);
    const collectionName = url.searchParams.get('collection') ?? 'default';

    const config: Partial<NativeRagConfig> = {
      vectorStore: {
        collectionName,
        dimension: 384,
        distanceMetric: 'cosine',
      },
    };

    await initializeNativeRag(config);

    switch (action) {
      case 'ingest': {
        const { files, options } = body as IngestRequest;
        if (!files || !Array.isArray(files) || files.length === 0) {
          return json({ ok: false, code: 'bad-request', message: 'files array required' }, 400);
        }

        const fileBuffers = files.map(f => ({
          buffer: parseBase64File(f.content),
          filename: f.filename,
        }));

        const results = await ingestMultipleAndIndex(fileBuffers, options);
        return json({ ok: true, results });
      }

      case 'search': {
        const { query, topK, filters, collections, useAgentic, useReranker } = body as SearchRequest;
        if (!query || typeof query !== 'string') {
          return json({ ok: false, code: 'bad-request', message: 'query string required' }, 400);
        }

        const results = await searchNative(query, {
          topK,
          filters,
          collections,
          useAgentic,
          useReranker,
        });
        return json({ ok: true, results });
      }

      case 'generate': {
        const { query, topK, filters, collections, useAgentic, stream } = body as GenerateRequest;
        if (!query || typeof query !== 'string') {
          return json({ ok: false, code: 'bad-request', message: 'query string required' }, 400);
        }

        if (stream) {
          const encoder = new TextEncoder();
          const stream = new ReadableStream({
            async start(controller) {
              try {
                await streamGenerateNative(query, {
                  topK,
                  filters,
                  collections,
                  useAgentic,
                  onContent: (content) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'content', content })}\n\n`));
                  },
                  onCitations: (citations) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'citations', citations })}\n\n`));
                  },
                  onComplete: (result) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'complete', ...result })}\n\n`));
                    controller.close();
                  },
                  onError: (error) => {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`));
                    controller.close();
                  },
                });
              } catch (error) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'error', message: errMsg(error) })}\n\n`));
                controller.close();
              }
            },
          });
          return new Response(stream, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              'Connection': 'keep-alive',
            },
          });
        }

        const result = await generateNative(query, {
          topK,
          filters,
          collections,
          useAgentic,
        });
        return json({ ok: true, ...result });
      }

      case 'delete': {
        const { source } = body as { source: string };
        if (!source) {
          return json({ ok: false, code: 'bad-request', message: 'source required' }, 400);
        }
        const count = await deleteDocument(source);
        return json({ ok: true, deleted: count });
      }

      case 'clear': {
        await clearCollection();
        return json({ ok: true, message: 'Collection cleared' });
      }

      case 'stats': {
        const stats = await getCollectionStats();
        return json({ ok: true, stats });
      }

      case 'documents': {
        const url = new URL(req.url);
        const limit = parseInt(url.searchParams.get('limit') || '100');
        const offset = parseInt(url.searchParams.get('offset') || '0');
        
        const rag = await initializeNativeRag(config);
        const records = await getVectorStoreRecords(rag.vectorStore, limit, offset);
        
        // Group by source
        const docMap = new Map<string, {
          id: string;
          name: string;
          type: string;
          size: number;
          status: 'indexed';
          chunks: number;
          uploadedAt: number;
        }>();
        
        for (const record of records) {
          const source = record.metadata.source as string || 'unknown';
          if (!docMap.has(source)) {
            docMap.set(source, {
              id: source,
              name: source,
              type: record.metadata.type as string || 'unknown',
              size: record.metadata.size as number || 0,
              status: 'indexed',
              chunks: 0,
              uploadedAt: record.metadata.uploadedAt as number || Date.now(),
            });
          }
          const doc = docMap.get(source)!;
          doc.chunks++;
        }
        
        const documents = Array.from(docMap.values()).sort((a, b) => b.uploadedAt - a.uploadedAt);
        return json({ ok: true, documents });
      }

      case 'configure': {
        const { config: newConfig } = body as ConfigRequest;
        await initializeNativeRag({ ...config, ...newConfig });
        return json({ ok: true, message: 'Configuration updated' });
      }

      default:
        return json({ ok: false, code: 'bad-request', message: `Unknown action: ${action}` }, 400);
    }
  } catch (error) {
    console.error('[rag/native] Error:', error);
    return json({ ok: false, code: 'server-error', message: errMsg(error) }, 500);
  }
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  try {
    const url = new URL(req.url);
    const action = url.searchParams.get('action');
    const collectionName = url.searchParams.get('collection') ?? 'default';

    const config: Partial<NativeRagConfig> = {
      vectorStore: {
        collectionName,
        dimension: 384,
        distanceMetric: 'cosine',
      },
    };

    await initializeNativeRag(config);

    switch (action) {
      case 'stats': {
        const stats = await getCollectionStats();
        return json({ ok: true, stats });
      }

      case 'config': {
        return json({ ok: true, config });
      }

      default:
        return json({ ok: false, code: 'bad-request', message: `Unknown action: ${action}` }, 400);
    }
  } catch (error) {
    console.error('[rag/native] Error:', error);
    return json({ ok: false, code: 'server-error', message: errMsg(error) }, 500);
  }
}