import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { errMsg, json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  const events = defaultTaskQueue.getStore().getEvents(taskId);
  return json({ ok: true, task, events });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  let body: { status?: string; progressPercent?: number; currentPhase?: string; currentStep?: string; resultSummary?: string; errorCode?: string; errorMessage?: string; cancel?: boolean; pause?: boolean; resume?: boolean; retry?: boolean; approve?: boolean; deny?: boolean };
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

  if (body.approve !== undefined) {
    const updated = defaultTaskQueue.getStore().update(taskId, { requiresApproval: true, approved: true });
    if (!updated) {
      return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
    }
    return json({ ok: true, task: updated });
  }

  if (body.deny !== undefined) {
    const updated = defaultTaskQueue.getStore().update(taskId, { requiresApproval: true, approved: false });
    if (!updated) {
      return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
    }
    return json({ ok: true, task: updated });
  }

  return json({ ok: false, code: 'bad-request', message: 'No valid action specified.' }, 400);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const updated = defaultTaskQueue.cancel(taskId);
  if (!updated) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }
  return json({ ok: true, task: updated });
}
