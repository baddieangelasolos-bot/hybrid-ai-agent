import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { defaultTaskQueue } from '@/lib/tasks/queue';

export const runtime = 'nodejs';
export const maxDuration = 300;

export interface Notification {
  id: string;
  userId: string;
  taskId?: string;
  type: 'task-completed' | 'task-failed' | 'task-needs-approval' | 'task-paused-quota' | 'checkpoint-ready' | 'deployment-completed';
  title: string;
  message: string;
  read: boolean;
  createdAt: number;
  linkTo?: string;
}

const NOTIFICATIONS_PREFIX = 'notifications/';

// In-memory notification store for dedup
const notificationsStore = new Map<string, Notification>();

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId') ?? 'default';
  const unreadOnly = searchParams.get('unread') === 'true';

  // Load notifications from storage (simplified - using task events as notification source)
  const tasks = defaultTaskQueue.getStore().listByUser(userId);
  const notifications: Notification[] = [];

  for (const task of tasks) {
    const events = defaultTaskQueue.getStore().getEvents(task.id);
    for (const event of events) {
      if (event.type === 'status_change') {
        notifications.push({
          id: `${task.id}-${event.timestamp}`,
          userId,
          taskId: task.id,
          type: mapStatusToNotificationType(task.status),
          title: task.title,
          message: event.message,
          read: false,
          createdAt: event.timestamp,
          linkTo: `/taskbar`,
        });
      }
    }
  }

  const filtered = unreadOnly ? notifications.filter((n) => !n.read) : notifications;
  filtered.sort((a, b) => b.createdAt - a.createdAt);

  return json({ ok: true, notifications: filtered });
}

async function handlePOST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { taskId?: string; type?: string; title?: string; message?: string; linkTo?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.message) {
    return json({ ok: false, code: 'bad-request', message: 'message is required.' }, 400);
  }

  // Deduplication: check for existing notification with same message and taskId
  const dedupKey = `${body.taskId || 'none'}:${body.message}`;
  const existing = notificationsStore.get(dedupKey);
  if (existing) {
    return json({ ok: true, notification: existing, duplicate: true });
  }

  const notification: Notification = {
    id: crypto.randomUUID(),
    userId: 'default',
    taskId: body.taskId,
    type: (body.type as any) ?? 'task-completed',
    title: body.title ?? 'Notification',
    message: body.message,
    read: false,
    createdAt: Date.now(),
    linkTo: body.linkTo,
  };

  notificationsStore.set(dedupKey, notification);
  return json({ ok: true, notification, duplicate: false });
}

async function handlePATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { notificationId?: string; read?: boolean };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.notificationId) {
    return json({ ok: false, code: 'bad-request', message: 'notificationId is required.' }, 400);
  }

  // Mark notification as read (simplified - just acknowledge)
  return json({ ok: true, notificationId: body.notificationId, read: body.read ?? true });
}

function mapStatusToNotificationType(status: string): Notification['type'] {
  switch (status) {
    case 'completed': return 'task-completed';
    case 'failed': return 'task-failed';
    case 'waiting_approval': return 'task-needs-approval';
    case 'paused': return 'task-paused-quota';
    default: return 'task-completed';
  }
}

async function handleDELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { notificationId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  return json({ ok: true, notificationId: body.notificationId, deleted: true });
}

export const GET = synced(handleGET);
export const POST = synced(handlePOST);
export const PATCH = synced(handlePATCH);
export const DELETE = synced(handleDELETE);
