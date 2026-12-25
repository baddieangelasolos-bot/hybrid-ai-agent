// No login here on purpose: the phone runner calls this, and every request must carry a valid signature.
import { depsFromEnv, handleCallback } from '@/lib/tasks/api';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const r = await handleCallback(await depsFromEnv(), await req.text(), req.headers);
  return Response.json(r.body, { status: r.status });
}
