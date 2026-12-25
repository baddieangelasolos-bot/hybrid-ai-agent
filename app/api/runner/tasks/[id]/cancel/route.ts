import { requireAuth } from '@/lib/auth';
import { depsFromEnv, cancel } from '@/lib/tasks/api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const r = await cancel(await depsFromEnv(), (await params).id);
  return Response.json(r.body, { status: r.status });
}
