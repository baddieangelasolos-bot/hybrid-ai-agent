import { requireAuth } from '@/lib/auth';
import { json, errMsg } from '@/lib/http';
import { notificationStore } from '@/lib/notifications/store';

export const runtime = 'nodejs';

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId') ?? 'default';

  try {
    const preferences = await notificationStore.getPreferences(userId);
    return json({ ok: true, preferences });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handlePATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { userId?: string; preferences: Record<string, unknown> };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const userId = body.userId ?? 'default';

  try {
    const preferences = await notificationStore.updatePreferences(userId, body.preferences as any);
    return json({ ok: true, preferences });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

export const GET = handleGET;
export const PATCH = handlePATCH;