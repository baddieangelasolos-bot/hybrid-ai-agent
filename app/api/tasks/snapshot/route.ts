import { requireAuth } from '@/lib/auth';
import { configureDurableStores } from '@/lib/durable';
import { errMsg, json } from '@/lib/http';
import { listTasks } from '@/lib/tasks/engine';
import { restoreSnapshot, snapshotTasks } from '@/lib/tasks/store';

configureDurableStores();

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OWNER = 'owner';

/** Exports all task records so the client can keep a durable copy in its own storage. */
export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  const tasks = await listTasks(OWNER);
  return new Response(snapshotTasks(tasks), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** Restores a snapshot after a cold start; newer local records are never overwritten. */
export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;
  try {
    const raw = await req.text();
    const result = await restoreSnapshot(raw);
    return json({ ok: true, ...result });
  } catch (e) {
    return json({ ok: false, code: 'bad-snapshot', message: errMsg(e) }, 400);
  }
}
