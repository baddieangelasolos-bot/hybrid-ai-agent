import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { errMsg, json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handlePOST(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;

  // Find the dead letter entry for this task
  const deadLetterEntries = defaultTaskQueue.getDeadLetterEntries();
  const entry = deadLetterEntries.find((e) => e.task.id === taskId);

  if (!entry) {
    return json({ ok: false, code: 'not-found', message: 'Dead letter entry not found for this task.' }, 404);
  }

  // Retry the dead letter entry
  const task = defaultTaskQueue.retryDeadLetter(entry.id);

  if (!task) {
    return json({ ok: false, code: 'retry-failed', message: 'Failed to retry dead letter entry.' }, 500);
  }

  return json({ ok: true, task });
}

export const POST = synced(handlePOST);