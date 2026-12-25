import { requireAuth } from '@/lib/auth';
import { depsFromEnv, deviceHealth } from '@/lib/tasks/api';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const r = await deviceHealth(await depsFromEnv());
  return Response.json(r.body, { status: r.status });
}
