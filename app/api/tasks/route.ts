import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { TaskType } from '@/lib/tasks/types';
import { errMsg, json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  let body: { userId?: string; title?: string; type?: TaskType; description?: string; idempotencyKey?: string; requiresApproval?: boolean; metadata?: Record<string, unknown> };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.userId || !body.title) {
    return json({ ok: false, code: 'bad-request', message: 'userId and title are required.' }, 400);
  }

  const validTypes: TaskType[] = ['chat', 'coding', 'browser', 'research', 'selfmod', 'vercel', 'maintenance'];
  const type: TaskType = (body.type ?? 'chat') as TaskType;
  if (!validTypes.includes(type)) {
    return json({ ok: false, code: 'bad-request', message: `Invalid type. Must be one of: ${validTypes.join(', ')}.` }, 400);
  }

  const task = defaultTaskQueue.enqueue({
    userId: body.userId,
    title: body.title,
    type,
    description: body.description,
    idempotencyKey: body.idempotencyKey ?? crypto.randomUUID(),
    requiresApproval: body.requiresApproval ?? false,
    metadata: body.metadata ?? {},
  });

  return json({ ok: true, task });
}

export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  const stats = searchParams.get('stats') === 'true';

  if (stats) {
    return json({ ok: true, stats: defaultTaskQueue.getStats() });
  }

  if (userId) {
    const tasks = defaultTaskQueue.getUserTasks(userId);
    return json({ ok: true, tasks });
  }

  const allTasks = defaultTaskQueue.getStore().listAll();
  return json({ ok: true, tasks: allTasks });
}
