import { synced } from '@/lib/tasks/sync';
import { requireAuth } from '@/lib/auth';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { errMsg, json } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handleGET(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const store = defaultTaskQueue.getStore();
  const artifacts = store.getArtifactsByTask(taskId);
  return json({ ok: true, artifacts });
}

async function handlePOST(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const store = defaultTaskQueue.getStore();
  const task = store.get(taskId);
  if (!task) {
    return json({ ok: false, code: 'not-found', message: 'Task not found.' }, 404);
  }

  let body: { name?: string; type?: string; content?: string; url?: string; metadata?: Record<string, unknown> };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.name || !body.type) {
    return json({ ok: false, code: 'bad-request', message: 'name and type are required.' }, 400);
  }

  const artifact = store.addArtifact(taskId, {
    name: body.name,
    type: body.type as any,
    content: body.content,
    url: body.url,
    size: body.content ? Buffer.byteLength(body.content, 'utf8') : undefined,
    metadata: body.metadata ?? {},
  });

  return json({ ok: true, artifact });
}

async function handleDELETE(req: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { taskId } = await params;
  const store = defaultTaskQueue.getStore();

  let body: { artifactId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (!body.artifactId) {
    return json({ ok: false, code: 'bad-request', message: 'artifactId is required.' }, 400);
  }

  const deleted = store.deleteArtifact(body.artifactId);
  return json({ ok: true, deleted, artifactId: body.artifactId });
}

export async function GET_ARTIFACT(req: Request, { params }: { params: Promise<{ taskId: string; artifactId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { artifactId } = await params;
  const store = defaultTaskQueue.getStore();
  const artifact = store.getArtifact(artifactId);
  if (!artifact) {
    return json({ ok: false, code: 'not-found', message: 'Artifact not found.' }, 404);
  }
  return json({ ok: true, artifact });
}

export async function PATCH_ARTIFACT(req: Request, { params }: { params: Promise<{ taskId: string; artifactId: string }> }): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const { artifactId } = await params;
  const store = defaultTaskQueue.getStore();

  let body: { name?: string; content?: string; url?: string; metadata?: Record<string, unknown> };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  const artifact = store.updateArtifact(artifactId, {
    name: body.name,
    content: body.content,
    url: body.url,
    metadata: body.metadata,
  });
  if (!artifact) {
    return json({ ok: false, code: 'not-found', message: 'Artifact not found.' }, 404);
  }
  return json({ ok: true, artifact });
}

export const GET = synced(handleGET);
export const POST = synced(handlePOST);
export const DELETE = synced(handleDELETE);
