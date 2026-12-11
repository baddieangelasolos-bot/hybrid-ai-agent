import { requireAuth } from '@/lib/auth';
import { json, errMsg } from '@/lib/http';
import { notificationStore } from '@/lib/notifications/store';

export const runtime = 'nodejs';

async function handleGET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { id } = await params;

  try {
    const trigger = await notificationStore.getTrigger(id);
    if (!trigger) {
      return json({ ok: false, code: 'not-found', message: 'Trigger not found.' }, 404);
    }
    return json({ ok: true, trigger });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handlePATCH(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { id } = await params;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  try {
    const trigger = await notificationStore.updateTrigger(id, body as any);
    if (!trigger) {
      return json({ ok: false, code: 'not-found', message: 'Trigger not found.' }, 404);
    }
    return json({ ok: true, trigger });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handleDELETE(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { id } = await params;

  try {
    const deleted = await notificationStore.deleteTrigger(id);
    if (!deleted) {
      return json({ ok: false, code: 'not-found', message: 'Trigger not found.' }, 404);
    }
    return json({ ok: true, triggerId: id, deleted: true });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

export const GET = handleGET;
export const PATCH = handlePATCH;
export const DELETE = handleDELETE;