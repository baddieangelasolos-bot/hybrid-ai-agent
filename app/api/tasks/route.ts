import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { createTask, listTasks } from '@/lib/tasks/engine';
import { registerBuiltinTaskHandlers } from '@/lib/tasks/handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

registerBuiltinTaskHandlers();

const OWNER = 'owner';

export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  const tasks = await listTasks(OWNER);
  return json({ ok: true, tasks, types: ['research'] });
}

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: { type?: unknown; title?: unknown; request?: unknown; idempotencyKey?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  const type = typeof body.type === 'string' ? body.type : '';
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const request = typeof body.request === 'string' ? body.request.trim() : '';
  if (!type || !request) return json({ ok: false, code: 'bad-request', message: 'type and request are required.' }, 400);
  if (!title) return json({ ok: false, code: 'bad-request', message: 'title is required.' }, 400);
  try {
    const { task, duplicate } = await createTask({
      userId: OWNER,
      type,
      title,
      request,
      idempotencyKey: typeof body.idempotencyKey === 'string' && body.idempotencyKey ? body.idempotencyKey : undefined,
    });
    return json({ ok: true, task, duplicate });
  } catch (e) {
    return json({ ok: false, code: 'create-failed', message: errMsg(e) }, 400);
  }
}
