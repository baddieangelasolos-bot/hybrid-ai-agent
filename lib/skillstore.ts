import { safeFetch } from './safe-fetch';

// T41: file-based skills. `skills/<name>.md` in the repo is the source; the Cloudflare Worker (workers/skills) is an optional edge copy that
// filters server-side. EDITH loads only the few skills that match the task, never all of them.

export interface Skill {
  name: string;
  description: string;
  tags: string[];
  body: string;
}

const NAME = /^[a-z0-9][a-z0-9-]{1,48}$/;

export function parseSkill(md: string, fallbackName = ''): Skill | null {
  const m = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!m) return null;
  const head: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) head[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  const name = (head.name || fallbackName).toLowerCase();
  if (!NAME.test(name) || !head.description) return null;
  return { name, description: head.description.slice(0, 200), tags: (head.tags ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20), body: m[2].trim().slice(0, 4000) };
}

const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

/** How well a skill fits the task: tag and name hits count most, description words a little. 0 = unrelated. */
export function scoreSkill(skill: Pick<Skill, 'name' | 'description' | 'tags'>, task: string): number {
  const text = ' ' + words(task).join(' ') + ' ';
  const w = new Set(words(task));
  let score = 0;
  for (const tag of skill.tags) {
    const t = tag.toLowerCase();
    if (t.includes(' ') ? text.includes(' ' + t + ' ') : w.has(t)) score += 3;
  }
  for (const part of skill.name.split('-')) if (part.length >= 3 && w.has(part)) score += 2;
  for (const d of new Set(words(skill.description))) if (d.length >= 5 && w.has(d)) score += 1;
  return score;
}

export function selectSkills(skills: Skill[], task: string, max = 2): Skill[] {
  return skills
    .map((s) => ({ s, score: scoreSkill(s, task) }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.s);
}

// --- loading --------------------------------------------------------------------------------------------------------
let cache: { at: number; skills: Skill[]; from: string } | null = null;
const TTL = 10 * 60_000;
export const resetSkillCache = () => (cache = null);

async function fromGithub(): Promise<Skill[]> {
  const repo = (process.env.GITHUB_REPO || 'baddieangelasolos-bot/hybrid-ai-agent').trim();
  const branch = (process.env.GITHUB_BRANCH || 'main').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]{1,80}$/.test(branch)) throw new Error('Bad repository setting.');
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'edith-skills' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const list = await safeFetch('https://api.github.com/repos/' + repo + '/contents/skills?ref=' + encodeURIComponent(branch), { headers, timeoutMs: 10000, maxBytes: 100_000, maxRedirects: 0 });
  if (!list.ok) throw new Error('GitHub ' + list.status);
  const files = (JSON.parse(list.text) as Array<{ name: string; type: string }>).filter((f) => f.type === 'file' && /^[a-z0-9-]+\.md$/.test(f.name) && f.name !== 'README.md').slice(0, 60);
  const out: Skill[] = [];
  await Promise.all(
    files.map(async (f) => {
      try {
        const r = await safeFetch('https://raw.githubusercontent.com/' + repo + '/' + branch + '/skills/' + f.name, { timeoutMs: 10000, maxBytes: 20_000, maxRedirects: 0 });
        const s = r.ok ? parseSkill(r.text, f.name.replace(/\.md$/, '')) : null;
        if (s) out.push(s);
      } catch {
        /* one bad file never blocks the others */
      }
    }),
  );
  return out;
}

/** Edge copy: the Worker already filters, so it returns only the matching skills. */
async function fromWorker(task: string, max: number): Promise<Skill[]> {
  const base = process.env.SKILLS_WORKER_URL?.trim().replace(/\/+$/, '');
  if (!base) throw new Error('no worker');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (process.env.SKILLS_WORKER_KEY) headers.Authorization = 'Bearer ' + process.env.SKILLS_WORKER_KEY;
  const r = await safeFetch(base + '/skills?max=' + max + '&q=' + encodeURIComponent(task.slice(0, 300)), { headers, timeoutMs: 4000, maxBytes: 60_000, maxRedirects: 0, contentTypes: ['application/json'] });
  if (!r.ok) throw new Error('Worker ' + r.status);
  const j = JSON.parse(r.text) as { skills?: Array<Partial<Skill>> };
  return (j.skills ?? []).filter((s) => s.name && s.body).slice(0, max).map((s) => ({ name: String(s.name), description: String(s.description ?? ''), tags: s.tags ?? [], body: String(s.body).slice(0, 4000) }));
}

export interface FoundSkills {
  skills: Skill[];
  from: 'edge' | 'github' | 'none';
  note?: string;
}

/** Skills for this task. Edge Worker first (if set up), then GitHub; if both fail EDITH just works without skills and says so. */
export async function findSkills(task: string, max = 2): Promise<FoundSkills> {
  try {
    if (process.env.SKILLS_WORKER_URL?.trim()) {
      const s = await fromWorker(task, max);
      return { skills: s, from: 'edge' };
    }
  } catch {
    /* fall back to GitHub */
  }
  try {
    if (!cache || Date.now() - cache.at > TTL) cache = { at: Date.now(), skills: await fromGithub(), from: 'github' };
    return { skills: selectSkills(cache.skills, task, max), from: 'github' };
  } catch (e) {
    return { skills: [], from: 'none', note: 'Skills could not be loaded right now (' + (e instanceof Error ? e.message.slice(0, 80) : 'error') + '). Continue without them.' };
  }
}
