import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { configureDurableStores } from '@/lib/durable';
import { applyAction, getTask } from '@/lib/tasks/engine';

configureDurableStores();
import type { TaskAction } from '@/lib/tasks/policies';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OWNER = 'owner';
const ACTIONS = new Set(['pause', 'resume', 'cancel', 'retry', 'approve', 'reject', 'heartbeat']);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  const { id } = await params;
  const task = await getTask(id, OWNER);
  if (!task) return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  return json({ ok: true, task });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  const { id } = await params;
  let body: { action?: unknown; detail?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  const action = String(body.action ?? '');
  if (!ACTIONS.has(action)) return json({ ok: false, code: 'bad-request', message: 'Unknown action: ' + action }, 400);
  try {
    const task = await applyAction(id, OWNER, action as TaskAction, typeof body.detail === 'string' ? body.detail : undefined);
    return json({ ok: true, task });
  } catch (e) {
    return json({ ok: false, code: 'action-failed', message: errMsg(e) }, 409);
  }
}
