import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { defaultTaskQueue } from '@/lib/tasks/queue';

export const runtime = 'nodejs';
export const maxDuration = 300;

export interface BrowserSession {
  id: string;
  userId: string;
  taskId?: string;
  url: string;
  status: 'pending' | 'navigating' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
  currentPage?: string;
  actions: BrowserAction[];
  results?: any;
  createdAt: number;
  updatedAt: number;
}

export interface BrowserAction {
  id: string;
  type: 'navigate' | 'read' | 'extract' | 'click' | 'fill' | 'wait' | 'screenshot' | 'approve';
  target?: string;
  value?: string;
  status: 'pending' | 'completed' | 'failed' | 'waiting_approval';
  result?: string;
  timestamp: number;
}

const sessions = new Map<string, BrowserSession>();

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { userId?: string; url?: string; taskId?: string; action?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.url && !body.action) {
    return json({ ok: false, code: 'bad-request', message: 'url or action is required.' }, 400);
  }

  const sessionId = crypto.randomUUID();
  const now = Date.now();

  const session: BrowserSession = {
    id: sessionId,
    userId: body.userId ?? 'default',
    taskId: body.taskId,
    url: body.url ?? '',
    status: 'pending',
    actions: [],
    createdAt: now,
    updatedAt: now,
  };

  if (body.action) {
    session.actions.push({
      id: crypto.randomUUID(),
      type: body.action as any,
      target: body.url,
      status: 'pending',
      timestamp: now,
    });
    session.status = 'navigating';
  }

  sessions.set(sessionId, session);
  return json({ ok: true, session });
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');
  const userId = searchParams.get('userId') ?? 'default';

  if (sessionId) {
    const session = sessions.get(sessionId);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Browser session not found.' }, 404);
    }
    return json({ ok: true, session });
  }

  const userSessions = [...sessions.values()].filter((s) => s.userId === userId);
  return json({ ok: true, sessions: userSessions });
}

export async function PATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { sessionId?: string; status?: string; action?: BrowserAction; result?: any };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.sessionId) {
    return json({ ok: false, code: 'bad-request', message: 'sessionId is required.' }, 400);
  }

  const session = sessions.get(body.sessionId);
  if (!session) {
    return json({ ok: false, code: 'not-found', message: 'Browser session not found.' }, 404);
  }

  if (body.status) {
    session.status = body.status as any;
    session.updatedAt = Date.now();
  }

  if (body.action) {
    session.actions.push(body.action);
    session.updatedAt = Date.now();
  }

  if (body.result !== undefined) {
    session.results = body.result;
    session.updatedAt = Date.now();
  }

  sessions.set(body.sessionId, session);
  return json({ ok: true, session });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { sessionId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.sessionId) {
    return json({ ok: false, code: 'bad-request', message: 'sessionId is required.' }, 400);
  }

  const deleted = sessions.delete(body.sessionId);
  return json({ ok: true, deleted });
}
