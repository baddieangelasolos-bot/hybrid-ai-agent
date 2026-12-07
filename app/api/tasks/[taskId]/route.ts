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
  return json({ ok: true, task, events });
}

async function handlePATCH(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  let body: { status?: string; progressPercent?: number; currentPhase?: string; currentStep?: string; resultSummary?: string; errorCode?: string; errorMessage?: string; cancel?: boolean; pause?: boolean; resume?: boolean; retry?: boolean };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.cancel) {
    const updated = defaultTaskQueue.cancel(taskId);
    return json({ ok: true, task: updated });
  }

  if (body.pause) {
    const updated = defaultTaskQueue.pause(taskId);
    return json({ ok: true, task: updated });
  }

  if (body.resume) {
    const updated = defaultTaskQueue.resume(taskId);
    return json({ ok: true, task: updated });
  }

  if (body.retry) {
    const updated = defaultTaskQueue.retry(taskId);
    return json({ ok: true, task: updated });
  }

  if (body.status) {
    const updated = defaultTaskQueue.getStore().setStatus(taskId, body.status as any, body.errorMessage);
    return json({ ok: true, task: updated });
  }

  if (body.progressPercent !== undefined) {
    const updated = defaultTaskQueue.getStore().setProgress(taskId, body.progressPercent, body.currentPhase, body.currentStep);
    return json({ ok: true, task: updated });
  }

  return json({ ok: false, code: 'bad-request', message: 'No valid action specified.' }, 400);
}

async function handleDELETE(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const updated = defaultTaskQueue.cancel(taskId);
  if (!updated) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }
  return json({ ok: true, task: updated });
}

export const GET = synced(handleGET);
export const PATCH = synced(handlePATCH);
export const DELETE = synced(handleDELETE);
