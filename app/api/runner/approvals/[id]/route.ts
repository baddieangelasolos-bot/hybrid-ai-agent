import { requireAuth } from '@/lib/auth';
import { depsFromEnv, decide } from '@/lib/tasks/api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const r = await decide(await depsFromEnv(), (await params).id, body);
  return Response.json(r.body, { status: r.status });
}
