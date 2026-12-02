import { requireAuth } from '@/lib/auth';
import { json } from '@/lib/http';
import { recoverAbandoned, runDueTasks } from '@/lib/tasks/engine';
import { registerBuiltinTaskHandlers } from '@/lib/tasks/handlers';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

registerBuiltinTaskHandlers();

async function tick(): Promise<Response> {
  const recovered = await recoverAbandoned();
  const { claimed, ran } = await runDueTasks({ owner: 'worker-' + process.pid.toString(36), runTimeoutMs: 45_000 });
  return json({ ok: true, recovered, claimed, ran, at: Date.now() });
}

/** Foreground worker tick. The client Taskbar calls this; a Vercel cron can call it too (GET). */
export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  return tick();
}

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  return tick();
}
