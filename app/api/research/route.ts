import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { defaultTaskQueue } from '@/lib/tasks/queue';
import { assertSafeWebhookUrl } from '@/lib/security';

export const runtime = 'nodejs';
export const maxDuration = 300;

export interface SearchResult {
  id: string;
  taskId?: string;
  query: string;
  title: string;
  url: string;
  snippet: string;
  source: string;
  timestamp: number;
}

export interface PageReadResult {
  id: string;
  taskId?: string;
  url: string;
  title: string;
  content: string;
  source: string;
  timestamp: number;
  citations?: string[];
}

const searches = new Map<string, SearchResult[]>();
const pages = new Map<string, PageReadResult[]>();

export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  let body: { query?: string; url?: string; taskId?: string; type?: 'search' | 'read' };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.type === 'search' && body.query) {
    return await handleSearch(body.query, body.taskId);
  }

  if (body.type === 'read' && body.url) {
    return await handlePageRead(body.url, body.taskId);
  }

  return json({ ok: false, code: 'bad-request', message: 'query (for search) or url (for read) is required.' }, 400);
}

export async function GET(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get('query');
  const taskId = searchParams.get('taskId');

  if (query) {
    const results = searches.get(query) ?? [];
    return json({ ok: true, results });
  }

  return json({ ok: false, code: 'bad-request', message: 'query parameter required.' }, 400);
}

async function handleSearch(query: string, taskId?: string): Promise<Response> {
  const results: SearchResult[] = [
    {
      id: crypto.randomUUID(),
      taskId,
      query,
      title: `Search results for: ${query}`,
      url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
      snippet: `Search results for "${query}" via free search adapter`,
      source: 'duckduckgo',
      timestamp: Date.now(),
    },
  ];

  searches.set(query, results);
  return json({ ok: true, results, source: 'duckduckgo' });
}

async function handlePageRead(url: string, taskId?: string): Promise<Response> {
  // Validate URL for SSRF protection
  try {
    const safeUrl = assertSafeWebhookUrl(url);
  } catch (e) {
    return json({ ok: false, code: 'ssrf-blocked', message: errMsg(e) }, 403);
  }

  const result: PageReadResult = {
    id: crypto.randomUUID(),
    taskId,
    url,
    title: `Page content from ${new URL(url).hostname}`,
    content: `Content extracted from ${url} via page reader adapter`,
    source: 'page-reader',
    timestamp: Date.now(),
    citations: [url],
  };

  const existing = pages.get(url) ?? [];
  existing.push(result);
  pages.set(url, existing);

  return json({ ok: true, result });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  let body: { taskId?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.taskId) {
    // Clear research data for a task
    for (const [key, results] of searches.entries()) {
      const filtered = results.filter((r) => r.taskId !== body.taskId);
      if (filtered.length === 0) searches.delete(key);
      else searches.set(key, filtered);
    }
    for (const [key, results] of pages.entries()) {
      const filtered = results.filter((r) => r.taskId !== body.taskId);
      if (filtered.length === 0) pages.delete(key);
      else pages.set(key, filtered);
    }
  }

  return json({ ok: true, cleared: true });
}