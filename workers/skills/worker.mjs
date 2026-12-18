// EDITH skills at the edge (Cloudflare Worker, free plan). Keeps a copy of the repo's skills/ folder in KV, refreshed every hour from GitHub,
// and answers "which skills fit this task?" so EDITH only downloads the 1-2 that matter.
// Routes (all need `Authorization: Bearer <SKILLS_WORKER_KEY>`): GET /skills?q=...&max=2   POST /sync   GET /health

const NAME = /^[a-z0-9][a-z0-9-]{1,48}$/;

export function parseSkill(md, fallbackName = '') {
  const m = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!m) return null;
  const head = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) head[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  const name = (head.name || fallbackName).toLowerCase();
  if (!NAME.test(name) || !head.description) return null;
  return { name, description: head.description.slice(0, 200), tags: (head.tags ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20), body: m[2].trim().slice(0, 4000) };
}

const words = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

export function scoreSkill(skill, task) {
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

/** Copies skills/*.md from GitHub into KV. Removes skills that no longer exist in the repo. */
export async function sync(env, fetchFn = fetch) {
  const repo = env.GITHUB_REPO || 'baddieangelasolos-bot/hybrid-ai-agent';
  const branch = env.GITHUB_BRANCH || 'main';
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'edith-skills-worker' };
  if (env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + env.GITHUB_TOKEN;
  const res = await fetchFn('https://api.github.com/repos/' + repo + '/contents/skills?ref=' + encodeURIComponent(branch), { headers });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  const files = (await res.json()).filter((f) => f.type === 'file' && /^[a-z0-9-]+\.md$/.test(f.name) && f.name !== 'README.md').slice(0, 60);
  const skills = [];
  for (const f of files) {
    const r = await fetchFn('https://raw.githubusercontent.com/' + repo + '/' + branch + '/skills/' + f.name, { headers: { 'User-Agent': 'edith-skills-worker' } });
    if (!r.ok) continue;
    const s = parseSkill(await r.text(), f.name.replace(/\.md$/, ''));
    if (s) skills.push(s);
  }
  if (skills.length === 0) throw new Error('No valid skills found; the old copy was kept.');
  for (const s of skills) await env.SKILLS.put('skill:' + s.name, JSON.stringify(s));
  await env.SKILLS.put('index', JSON.stringify(skills.map(({ name, description, tags }) => ({ name, description, tags }))));
  const old = await env.SKILLS.list({ prefix: 'skill:' });
  const keep = new Set(skills.map((s) => 'skill:' + s.name));
  for (const k of old.keys) if (!keep.has(k.name)) await env.SKILLS.delete(k.name);
  return { count: skills.length };
}

function authorized(request, env) {
  const key = env.SKILLS_WORKER_KEY || '';
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!key || got.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleRequest(request, env, fetchFn = fetch) {
  if (!authorized(request, env)) return json({ error: 'unauthorized' }, 401);
  const url = new URL(request.url);
  if (request.method === 'GET' && url.pathname === '/health') {
    const idx = JSON.parse((await env.SKILLS.get('index')) || '[]');
    return json({ ok: true, count: idx.length });
  }
  if (request.method === 'POST' && url.pathname === '/sync') {
    try {
      return json({ ok: true, ...(await sync(env, fetchFn)) });
    } catch (e) {
      return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 502);
    }
  }
  if (request.method === 'GET' && url.pathname === '/skills') {
    const q = (url.searchParams.get('q') || '').slice(0, 300);
    const max = Math.min(3, Math.max(1, Number(url.searchParams.get('max')) || 2));
    const idx = JSON.parse((await env.SKILLS.get('index')) || '[]');
    const top = idx.map((s) => ({ s, score: scoreSkill(s, q) })).filter((x) => x.score >= 3).sort((a, b) => b.score - a.score).slice(0, max);
    const skills = [];
    for (const { s } of top) {
      const full = await env.SKILLS.get('skill:' + s.name);
      if (full) skills.push(JSON.parse(full));
    }
    return json({ skills });
  }
  return json({ error: 'not found' }, 404);
}

export default {
  fetch: (request, env) => handleRequest(request, env),
  scheduled: (_event, env, ctx) => ctx.waitUntil(sync(env)),
};
