import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { getBrowserManager } from '@/lib/browser/manager/manager';

export const runtime = 'nodejs';
export const maxDuration = 300;

const manager = getBrowserManager();

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { url?: string; viewport?: { width: number; height: number } };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.url) {
    return json({ ok: false, code: 'bad-request', message: 'url is required.' }, 400);
  }

  try {
    const session = await manager.createSession({
      viewport: body.viewport,
      initialUrl: body.url,
    });
    return json({ ok: true, session });
  } catch (error) {
    return json({ ok: false, code: 'browser-error', message: error instanceof Error ? error.message : 'Failed to create browser session' }, 500);
  }
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get('sessionId');
  const action = searchParams.get('action'); // 'console', 'network', 'content', 'screenshot'

  if (sessionId) {
    if (action === 'console') {
      const result = await manager.getConsoleLogs(sessionId);
      return json(result);
    }
    if (action === 'network') {
      const result = await manager.getNetworkRequests(sessionId);
      return json(result);
    }
    if (action === 'content') {
      try {
        const content = await manager.getPageContent(sessionId);
        return json({ ok: true, content });
      } catch (error) {
        return json({ ok: false, code: 'browser-error', message: error instanceof Error ? error.message : 'Failed to get page content' }, 500);
      }
    }
    if (action === 'screenshot') {
      const fullPage = searchParams.get('fullPage') === 'true';
      try {
        const result = await manager.screenshot(sessionId, { fullPage });
        return json(result);
      } catch (error) {
        return json({ ok: false, code: 'browser-error', message: error instanceof Error ? error.message : 'Failed to take screenshot' }, 500);
      }
    }

    try {
      const session = manager.getSession(sessionId);
      return json({ ok: true, session });
    } catch {
      return json({ ok: false, code: 'not-found', message: 'Browser session not found.' }, 404);
    }
  }

  const sessions = manager.getAllSessions();
  return json({ ok: true, sessions });
}

export async function PATCH(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { sessionId?: string; action?: { type: string; selector?: string; value?: string; url?: string; options?: any }; approved?: boolean; domain?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.sessionId) {
    return json({ ok: false, code: 'bad-request', message: 'sessionId is required.' }, 400);
  }

  try {
    // Handle domain approval
    if (body.domain) {
      if (body.approved === true) {
        manager.approveDomain(body.sessionId, body.domain);
      }
      return json({ ok: true });
    }

    // Handle action approval
    if (body.approved !== undefined) {
      manager.approveAction(body.sessionId, body.approved);
      return json({ ok: true });
    }

    // Execute action
    if (body.action) {
      let result;
      switch (body.action.type) {
        case 'navigate':
          result = await manager.navigate(body.sessionId, body.action.url!);
          break;
        case 'click':
          result = await manager.click(body.sessionId, body.action.selector!);
          break;
        case 'fill':
          result = await manager.fill(body.sessionId, body.action.selector!, body.action.value!);
          break;
        case 'extract':
          result = await manager.extract(body.sessionId, body.action.selector!, body.action.options);
          break;
        case 'screenshot':
          result = await manager.screenshot(body.sessionId, body.action.options);
          break;
        case 'wait':
          result = await manager.wait(body.sessionId, body.action.options);
          break;
        default:
          return json({ ok: false, code: 'bad-request', message: `Unknown action: ${body.action.type}` }, 400);
      }
      return json(result);
    }

    return json({ ok: false, code: 'bad-request', message: 'action, approved, or domain is required.' }, 400);
  } catch (error) {
    return json({ ok: false, code: 'browser-error', message: error instanceof Error ? error.message : 'Action failed' }, 500);
  }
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

  try {
    await manager.closeSession(body.sessionId);
    return json({ ok: true, deleted: true });
  } catch (error) {
    return json({ ok: false, code: 'browser-error', message: error instanceof Error ? error.message : 'Failed to close session' }, 500);
  }
}