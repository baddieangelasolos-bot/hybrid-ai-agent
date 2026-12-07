import { synced } from '@/lib/edith-code/sync';
import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { edithCodeManager } from '@/lib/edith-code/manager';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handleGET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  const sessionId = searchParams.get('sessionId');

  if (sessionId) {
    const session = edithCodeManager.getSession(sessionId);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Session not found.' }, 404);
    }
    const fileChanges = edithCodeManager.getFileChanges(sessionId);
    const actions = edithCodeManager.getActions(sessionId);
    const diffSummary = edithCodeManager.getDiffSummary(sessionId);
    return json({ ok: true, session, fileChanges, actions, diffSummary });
  }

  if (userId) {
    const sessions = edithCodeManager.listSessions(userId);
    return json({ ok: true, sessions });
  }

  return json({ ok: false, code: 'bad-request', message: 'userId or sessionId is required.' }, 400);
}

async function handlePATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { sessionId?: string; mode?: 'plan' | 'build'; status?: string; approved?: boolean; currentFile?: string; planSummary?: string; diffSummary?: string; testResults?: string; action?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.sessionId) {
    return json({ ok: false, code: 'bad-request', message: 'sessionId is required.' }, 400);
  }

  if (body.mode !== undefined) {
    const session = edithCodeManager.setMode(body.sessionId, body.mode);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Session not found.' }, 404);
    }
    return json({ ok: true, session });
  }

  if (body.approved !== undefined) {
    const session = edithCodeManager.setApproval(body.sessionId, body.approved);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Session not found.' }, 404);
    }
    return json({ ok: true, session });
  }

  if (body.status) {
    const session = edithCodeManager.setStatus(body.sessionId, body.status as any);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Session not found.' }, 404);
    }
    return json({ ok: true, session });
  }

  if (body.action === 'export-patch') {
    const session = edithCodeManager.getSession(body.sessionId);
    if (!session) {
      return json({ ok: false, code: 'not-found', message: 'Session not found.' }, 404);
    }
    const fileChanges = edithCodeManager.getFileChanges(body.sessionId);
    const patch = generatePatch(fileChanges);
    return json({ ok: true, patch, filename: `session-${session.id}.patch` });
  }

  if (body.action === 'merge-branch') {
    try {
      const result = await edithCodeManager.mergeFeatureBranch(body.sessionId);
      return json({ ok: true, ...result });
    } catch (e) {
      return json({ ok: false, code: 'error', message: errMsg(e) }, 500);
    }
  }

  return json({ ok: false, code: 'bad-request', message: 'No valid action specified.' }, 400);
}

async function handleDELETE(req: Request): Promise<Response> {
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

  return json({ ok: true, sessionId: body.sessionId, deleted: true });
}

function generatePatch(fileChanges: any[]): string {
  let patch = '';
  for (const change of fileChanges) {
    if (change.diff) {
      patch += change.diff + '\n';
    }
  }
  return patch;
}

export const GET = synced(handleGET);
export const PATCH = synced(handlePATCH);
export const DELETE = synced(handleDELETE);