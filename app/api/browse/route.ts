import { requireAuth } from '@/lib/auth';
import { browse } from '@/lib/research/browse';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  if (!url || url.length > 2000) return Response.json({ ok: false, error: 'Type a web address.' }, { status: 400 });
  return Response.json(await browse(url));
}
