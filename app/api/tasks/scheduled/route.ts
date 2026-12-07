import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { json } from '@/lib/http';
import type { TaskRecord } from '@/lib/tasks/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  const includeNotDue = searchParams.get('includeNotDue') === 'true';
  const now = Date.now();

  let tasks: TaskRecord[] = [];
  if (userId) {
    tasks = defaultTaskQueue.getUserTasks(userId);
  } else {
    tasks = defaultTaskQueue.getStore().listAll();
  }

  const scheduledTasks = tasks.filter((t): t is TaskRecord => t.scheduledAt !== undefined);
  
  const result = includeNotDue
    ? scheduledTasks
    : scheduledTasks.filter((t) => t.scheduledAt && t.scheduledAt <= now);

  result.sort((a, b) => (a.scheduledAt ?? 0) - (b.scheduledAt ?? 0));

  return json({ ok: true, tasks: result });
}

export const GET = synced(handleGET);