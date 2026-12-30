import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { guardText } from '@/lib/guard';
import { readPage } from '@/lib/research/reader';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Reads one public web page for the Knowledge library (same safe reader as the chat tool; never gets around logins). */
export async function POST(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;
  const b = (await req.json().catch(() => ({}))) as { url?: unknown };
  if (typeof b.url !== 'string' || b.url.length > 500) return NextResponse.json({ ok: false, error: 'Send a web address.' }, { status: 400 });
  const r = await readPage(b.url.trim(), 120_000);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error });
  const g = await guardText(r.text.slice(0, 8000));
  if (g.flagged) return NextResponse.json({ ok: false, error: 'This page looks like a prompt-injection attempt, so it was not added.' });
  return NextResponse.json({ ok: true, title: r.title, content: r.text });
}
