import { requireAuth } from '@/lib/auth';
import { configureDurableStores } from '@/lib/durable';
import { json } from '@/lib/http';
import { recoverAbandoned, runDueTasks } from '@/lib/tasks/engine';
import { registerBuiltinTaskHandlers } from '@/lib/tasks/handlers';

configureDurableStores();

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

registerBuiltinTaskHandlers();

async function tick(): Promise<Response> {
  const recovered = await recoverAbandoned();
  const { claimed, ran } = await runDueTasks({ owner: 'worker-' + process.pid.toString(36), runTimeoutMs: 45_000 });
  return json({ ok: true, recovered, claimed, ran, at: Date.now() });
}

/** A configured CRON_SECRET (Bearer header) authorizes scheduled cron runs alongside the session cookie. */
function cronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = req.headers.get('authorization') ?? '';
  return header === 'Bearer ' + secret;
}

/** Foreground worker tick. The client Taskbar calls this; a Vercel cron can call it too (GET). */
export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied && !cronAuthorized(req)) return denied;
  return tick();
}

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied && !cronAuthorized(req)) return denied;
  return tick();
}
