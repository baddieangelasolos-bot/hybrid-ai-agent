import { requireAuth } from '@/lib/auth';
import { json, errMsg } from '@/lib/http';
import { notificationStore } from '@/lib/notifications/store';
import { 
  TriggerEvent, 
  TriggerCondition, 
  TriggerAction,
  NotificationTrigger,
} from '@/lib/notifications/types';

export const runtime = 'nodejs';

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId') ?? 'default';

  try {
    const triggers = await notificationStore.listTriggers(userId);
    return json({ ok: true, triggers });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

async function handlePOST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: {
    userId?: string;
    name: string;
    description?: string;
    event: TriggerEvent;
    conditions?: TriggerCondition[];
    actions?: TriggerAction[];
    enabled?: boolean;
  };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.name || !body.event) {
    return json({ ok: false, code: 'bad-request', message: 'name and event are required.' }, 400);
  }

  const userId = body.userId ?? 'default';

  try {
    const trigger = await notificationStore.createTrigger({
      name: `${userId}:${body.name}`,
      description: body.description ?? '',
      event: body.event,
      conditions: body.conditions ?? [],
      actions: body.actions ?? [],
      enabled: body.enabled ?? true,
    });
    return json({ ok: true, trigger });
  } catch (error) {
    return json({ ok: false, code: 'internal-error', message: errMsg(error) }, 500);
  }
}

export const GET = handleGET;
export const POST = handlePOST;