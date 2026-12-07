import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { defaultTaskQueue } from '@/lib/tasks/queue';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handlePOST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { idempotencyKey?: string; title?: string; type?: string; description?: string; draft?: boolean };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.title) {
    return json({ ok: false, code: 'bad-request', message: 'title is required.' }, 400);
  }

  // Check for existing task with same idempotency key via store
  const store = defaultTaskQueue.getStore();
  const existing = body.idempotencyKey ? store.findByIdempotencyKey(body.idempotencyKey) : undefined;
  if (existing) {
    return json({ ok: true, task: existing, duplicate: true });
  }

  const task = defaultTaskQueue.enqueue({
    userId: 'cli-user', // CLI sessions use a default user
    title: body.title,
    type: ((body.type as any) ?? 'chat') as any,
    description: body.description,
    idempotencyKey: body.idempotencyKey ?? crypto.randomUUID(),
    requiresApproval: false,
    metadata: { source: 'edith-cli', draft: body.draft === true },
  });

  return json({ ok: true, task, duplicate: false });
}

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId') ?? 'cli-user';
  const stats = searchParams.get('stats') === 'true';
  const drafts = searchParams.get('drafts') === 'true';

  if (stats) {
    return json({ ok: true, stats: defaultTaskQueue.getStats() });
  }

  const tasks = defaultTaskQueue.getStore().listByUser(userId);
  const filtered = drafts ? tasks.filter((t) => t.metadata?.draft === true) : tasks;
  return json({ ok: true, tasks: filtered });
}

async function handleDELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  // Cancel all tasks for CLI user via store
  const store = defaultTaskQueue.getStore();
  const tasks = store.listByUser('cli-user');
  for (const task of tasks) {
    defaultTaskQueue.cancel(task.id);
  }
  return json({ ok: true, cancelled: tasks.length });
}

async function handlePUT(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { taskId?: string; status?: string; progressPercent?: number; currentPhase?: string; errorMessage?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.taskId) {
    return json({ ok: false, code: 'bad-request', message: 'taskId is required.' }, 400);
  }

  const store = defaultTaskQueue.getStore();
  const task = store.get(body.taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  if (body.status) {
    const updated = store.setStatus(body.taskId, body.status as any, body.errorMessage);
    return json({ ok: true, task: updated });
  }

  if (body.progressPercent !== undefined) {
    const updated = store.setProgress(body.taskId, body.progressPercent, body.currentPhase);
    return json({ ok: true, task: updated });
  }

  return json({ ok: false, code: 'bad-request', message: 'No valid action specified.' }, 400);
}

export async function HEAD(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  return new Response(null, { status: 200 });
}

export const POST = synced(handlePOST);
export const GET = synced(handleGET);
export const DELETE = synced(handleDELETE);
export const PUT = synced(handlePUT);
