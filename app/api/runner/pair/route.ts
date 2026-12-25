import { requireAuth } from '@/lib/auth';
import { getDurableStore } from '@/lib/durable/store';
import { savePairing } from '@/lib/tasks/pairing';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const ok = (v: unknown): v is string => typeof v === 'string' && v.length >= 32 && v.length <= 200;
  if (!b || !ok(b.bridgeSecret) || !ok(b.callbackSecret) || !ok(b.cliToken)) return Response.json({ ok: false, message: 'Missing secrets.' }, { status: 400 });
  const db = getDurableStore();
  if (!db || !(await savePairing(db, { bridgeSecret: b.bridgeSecret, callbackSecret: b.callbackSecret, cliToken: b.cliToken }))) {
    return Response.json({ ok: false, message: 'Durable storage is not set up.' }, { status: 503 });
  }
  return Response.json({ ok: true });
}
