import { requireAuth } from '@/lib/auth';
import { driveConfigured, driveGet } from '@/lib/drive';
import { json } from '@/lib/http';
import { errMsg } from '@/lib/http';

export const runtime = 'nodejs';
export const maxDuration = 30;

const MEMORY_KEY = 'memory/facts';

interface MemoryFact {
  id: string;
  fact: string;
  tag: string;
  ts: number;
}

async function loadFacts(): Promise<MemoryFact[]> {
  if (!driveConfigured()) return [];
  try {
    const res = await driveGet(MEMORY_KEY);
    return JSON.parse(res.value) as MemoryFact[];
  } catch {
    return [];
  }
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const pathParts = url.pathname.split('/').filter(Boolean);
  const isCategoriesEndpoint = pathParts[pathParts.length - 1] === 'categories';

  try {
    if (isCategoriesEndpoint) {
      const facts = await loadFacts();
      const stats: Record<string, number> = {};
      for (const f of facts) {
        stats[f.tag] = (stats[f.tag] ?? 0) + 1;
      }
      const categories = Object.entries(stats)
        .map(([categoryId, count]) => ({ categoryId, count }))
        .sort((a, b) => b.count - a.count);
      return json({ ok: true, categories, totalCategories: categories.length, totalFacts: facts.length });
    }

    const category = url.searchParams.get('category');
    const query = url.searchParams.get('q');

    const facts = await loadFacts();

    if (category && query) {
      const q = query.toLowerCase();
      const results = facts
        .filter((f) => f.tag === category && f.fact.toLowerCase().includes(q))
        .sort((a, b) => b.ts - a.ts);
      return json({ ok: true, facts: results, count: results.length, category, query });
    }

    if (category) {
      const results = facts.filter((f) => f.tag === category).sort((a, b) => b.ts - a.ts);
      return json({ ok: true, facts: results, count: results.length, category });
    }

    if (query) {
      const q = query.toLowerCase();
      const results = facts.filter((f) => f.fact.toLowerCase().includes(q)).sort((a, b) => b.ts - a.ts);
      return json({ ok: true, facts: results, count: results.length, query });
    }

    return json({ ok: true, facts: facts.sort((a, b) => b.ts - a.ts), total: facts.length });
  } catch (e) {
    return json({ ok: false, code: 'unknown', message: errMsg(e) }, 500);
  }
}