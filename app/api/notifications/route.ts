import { requireAuth } from '@/lib/auth';
import { json, errMsg } from '@/lib/http';
import { notificationStore } from '@/lib/notifications/store';
import { NotificationQuery, CreateNotificationInput } from '@/lib/notifications/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId') ?? 'default';
  const unreadOnly = searchParams.get('unread') === 'true';
  const type = searchParams.get('type') as NotificationQuery['type'] | undefined;
  const level = searchParams.get('level') as NotificationQuery['level'] | undefined;
  const limit = parseInt(searchParams.get('limit') || '50', 10);
  const offset = parseInt(searchParams.get('offset') || '0', 10);
  const since = searchParams.get('since') ? parseInt(searchParams.get('since')!, 10) : undefined;
  const until = searchParams.get('until') ? parseInt(searchParams.get('until')!, 10) : undefined;

  const query: NotificationQuery = {
    userId,
    unreadOnly,
    type,
    level,
    limit,
    offset,
    since,
    until,
  };

  try {
    const notifications = await notificationStore.list(query);
    return json({ ok: true, notifications });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handlePOST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: CreateNotificationInput;
  try {
    body = (await req.json()) as CreateNotificationInput;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.message || !body.title) {
    return json({ ok: false, code: 'bad-request', message: 'title and message are required.' }, 400);
  }

  if (!body.userId) {
    body.userId = 'default';
  }

  try {
    const notification = await notificationStore.create(body);
    return json({ ok: true, notification, duplicate: false });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handlePATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { notificationId?: string; read?: boolean; markAllAsRead?: boolean; userId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const userId = body.userId ?? 'default';

  try {
    if (body.markAllAsRead) {
      const count = await notificationStore.markAllAsRead(userId);
      return json({ ok: true, markedCount: count });
    }

    if (!body.notificationId) {
      return json({ ok: false, code: 'bad-request', message: 'notificationId is required.' }, 400);
    }

    const notification = await notificationStore.markAsRead(body.notificationId);
    if (!notification) {
      return json({ ok: false, code: 'not-found', message: 'Notification not found.' }, 404);
    }

    return json({ ok: true, notification });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handleDELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { notificationId?: string; deleteAll?: boolean; userId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const userId = body.userId ?? 'default';

  try {
    if (body.deleteAll) {
      const count = await notificationStore.deleteAll(userId);
      return json({ ok: true, deletedCount: count });
    }

    if (!body.notificationId) {
      return json({ ok: false, code: 'bad-request', message: 'notificationId is required.' }, 400);
    }

    const deleted = await notificationStore.delete(body.notificationId);
    if (!deleted) {
      return json({ ok: false, code: 'not-found', message: 'Notification not found.' }, 404);
    }

    return json({ ok: true, notificationId: body.notificationId, deleted: true });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

export const GET = handleGET;
export const POST = handlePOST;
export const PATCH = handlePATCH;
export const DELETE = handleDELETE;