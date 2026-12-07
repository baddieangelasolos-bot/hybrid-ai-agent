import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { errMsg, json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handleGET(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  const events = defaultTaskQueue.getStore().getEvents(taskId);
  return json({ ok: true, events });
}

async function handlePOST(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  let body: { type?: string; message?: string; data?: Record<string, unknown> };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.message) {
    return json({ ok: false, code: 'bad-request', message: 'message is required.' }, 400);
  }

  const event = defaultTaskQueue.getStore().addEvent(taskId, (body.type as any) ?? 'log', body.message, body.data);
  return json({ ok: true, event });
}

export const GET = synced(handleGET);
export const POST = synced(handlePOST);
