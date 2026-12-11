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
    const stats = await notificationStore.getStats(userId);
    return json({ ok: true, stats });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

export const GET = handleGET;