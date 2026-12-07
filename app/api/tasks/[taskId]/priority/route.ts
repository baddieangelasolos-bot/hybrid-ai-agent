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

  let body: { priority?: number };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (typeof body.priority !== 'number') {
    return json({ ok: false, code: 'bad-request', message: 'priority (number 0-10) is required.' }, 400);
  }

  const priority = Math.max(0, Math.min(10, Math.floor(body.priority)));
  const updated = defaultTaskQueue.setTaskPriority(taskId, priority);
  if (!updated) {
    return json({ ok: false, code: 'update-failed', message: 'Failed to update task priority.' }, 500);
  }

  return json({ ok: true, task: updated });
}

export const POST = synced(handlePOST);