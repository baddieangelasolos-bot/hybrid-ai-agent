import { requireAuth } from '@/lib/auth';
import { depsFromEnv, listTasks, createTask } from '@/lib/tasks/api';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const r = await listTasks(await depsFromEnv());
  return Response.json(r.body, { status: r.status });
}

export async function POST(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const r = await createTask(await depsFromEnv(), body);
  return Response.json(r.body, { status: r.status });
}
