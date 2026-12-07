import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handlePOST(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const task = defaultTaskQueue.getStore().get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  if (task.status !== 'queued') {
    return json({ ok: false, code: 'invalid-status', message: 'Only queued tasks can be scheduled.' }, 400);
  }

  let body: { scheduledAt?: number };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (typeof body.scheduledAt !== 'number') {
    return json({ ok: false, code: 'bad-request', message: 'scheduledAt (timestamp in milliseconds) is required.' }, 400);
  }

  const scheduledAt = body.scheduledAt;
  if (scheduledAt <= Date.now()) {
    return json({ ok: false, code: 'bad-request', message: 'scheduledAt must be in the future.' }, 400);
  }

  const updated = defaultTaskQueue.scheduleTask(taskId, scheduledAt);
  if (!updated) {
    return json({ ok: false, code: 'schedule-failed', message: 'Failed to schedule task.' }, 500);
  }

  return json({ ok: true, task: updated });
}

export const POST = synced(handlePOST);