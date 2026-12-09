import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { nvidiaRagClient, type PromptRequest, type DocumentSearchRequest } from '@/lib/rag/nvidia-rag-client';

export const runtime = 'nodejs';
export const maxDuration = 300;

function parseSSEChunk(chunk: string): { event?: string; data: string } | null {
  const lines = chunk.split('\n');
  let event: string | undefined;
  let data = '';

  for (const line of lines) {
    if (line.startsWith('event: ')) {
      event = line.slice(7).trim();
    } else if (line.startsWith('data: ')) {
      data += line.slice(6).trim() + '\n';
    }
  }

  data = data.trim();
  if (!data && !event) return null;
  return { event, data };
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const stream = searchParams.get('stream') === 'true' || body.stream === true;

  try {
    switch (action) {
      case 'generate':
      case 'chat': {
        const promptRequest = body as unknown as PromptRequest;

        if (stream) {
          const encoder = new TextEncoder();
          const readable = new ReadableStream({
            async start(controller) {
              try {
                let firstChunk = true;
                for await (const chunk of nvidiaRagClient.generateStream(promptRequest)) {
                  const sseData = `data: ${JSON.stringify(chunk)}\n\n`;
                  controller.enqueue(encoder.encode(sseData));

                  if (firstChunk && chunk.citations) {
                    firstChunk = false;
                  }

                  if (chunk.choices[0]?.finish_reason === 'stop') {
                    break;
                  }
                }
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                controller.close();
              } catch (error) {
                controller.error(error);
              }
            },
          });

          return new Response(readable, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            },
          });
        }

        const result = await nvidiaRagClient.generate(promptRequest);
        return json({ ok: true, result });
      }

      case 'search': {
        const searchRequest = body as unknown as DocumentSearchRequest;
        const result = await nvidiaRagClient.search(searchRequest);
        return json({ ok: true, result });
      }

      case 'summary': {
        const { collection_name, file_name, blocking, timeout } = body as {
          collection_name: string;
          file_name: string;
          blocking?: boolean;
          timeout?: number;
        };

        if (!collection_name || !file_name) {
          return json({ ok: false, code: 'bad-request', message: 'collection_name and file_name are required.' }, 400);
        }

        const result = await nvidiaRagClient.getSummary(collection_name, file_name, blocking, timeout);
        return json({ ok: true, result });
      }

      case 'configuration': {
        const result = await nvidiaRagClient.getConfiguration();
        return json({ ok: true, result });
      }

      case 'health': {
        const checkDependencies = searchParams.get('check_dependencies') === 'true';
        const result = await nvidiaRagClient.healthCheck(checkDependencies);
        return json({ ok: true, result });
      }

      case 'metrics': {
        const result = await nvidiaRagClient.getMetrics();
        return json({ ok: true, result });
      }

      default:
        return json({ ok: false, code: 'bad-request', message: `Unknown action: ${action}. Supported: generate, chat, search, summary, configuration, health, metrics` }, 400);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[NVIDIA RAG Proxy] Error:', error);
    return json({ ok: false, code: 'rag-error', message }, 502);
  }
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action');

  try {
    switch (action) {
      case 'configuration': {
        const result = await nvidiaRagClient.getConfiguration();
        return json({ ok: true, result });
      }

      case 'health': {
        const checkDependencies = searchParams.get('check_dependencies') === 'true';
        const result = await nvidiaRagClient.healthCheck(checkDependencies);
        return json({ ok: true, result });
      }

      case 'metrics': {
        const result = await nvidiaRagClient.getMetrics();
        return json({ ok: true, result });
      }

      case 'summary': {
        const collectionName = searchParams.get('collection_name');
        const fileName = searchParams.get('file_name');
        const blocking = searchParams.get('blocking') === 'true';
        const timeout = parseInt(searchParams.get('timeout') ?? '300', 10);

        if (!collectionName || !fileName) {
          return json({ ok: false, code: 'bad-request', message: 'collection_name and file_name are required.' }, 400);
        }

        const result = await nvidiaRagClient.getSummary(collectionName, fileName, blocking, timeout);
        return json({ ok: true, result });
      }

      default:
        return json({ ok: false, code: 'bad-request', message: `Unknown action: ${action}. Supported: configuration, health, metrics, summary` }, 400);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[NVIDIA RAG Proxy] Error:', error);
    return json({ ok: false, code: 'rag-error', message }, 502);
  }
}