import { NextResponse } from 'next/server';
import { safeFetch } from '@/lib/safe-fetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Is the Local Brain endpoint (LOCAL_BRAIN_URL, for example an Ollama behind a Cloudflare tunnel) reachable, and which models does it list?
 * One tiny GET to {url}/models. The address and the key are never returned.
 */
export async function GET() {
  const raw = process.env.LOCAL_BRAIN_URL?.trim();
  if (!raw) return NextResponse.json({ configured: false, online: false, models: [] });
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const key = process.env.LOCAL_BRAIN_KEY?.trim();
    if (key) headers.Authorization = 'Bearer ' + key;
    const res = await safeFetch(raw.replace(/\/+$/, '') + '/models', { headers, timeoutMs: 5000, maxBytes: 200_000, maxRedirects: 0, contentTypes: ['application/json'] });
    if (!res.ok) return NextResponse.json({ configured: true, online: false, models: [], reason: res.status === 401 || res.status === 403 ? 'The endpoint rejected the key.' : 'The endpoint answered with an error (' + res.status + ').' });
    let models: string[] = [];
    try {
      const j = JSON.parse(res.text) as { data?: Array<{ id?: unknown }>; models?: Array<{ name?: unknown }> };
      models = [...(j.data ?? []).map((m) => m.id), ...(j.models ?? []).map((m) => m.name)].filter((x): x is string => typeof x === 'string').slice(0, 50);
    } catch {
      /* online, but the list is not readable */
    }
    return NextResponse.json({ configured: true, online: true, models });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    const reason = /public|https|private|URL|content type/i.test(msg) ? 'The address must be a public https address (your tunnel), not localhost or http.' : 'Your computer is not answering (off, asleep or the tunnel is down).';
    return NextResponse.json({ configured: true, online: false, models: [], reason });
  }
}
