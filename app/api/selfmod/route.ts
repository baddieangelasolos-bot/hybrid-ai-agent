import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { redactSecrets } from '@/lib/security';
import { pinnedRepo, selfModGithubConfig, selfModStatus, selfModVercelConfig } from '@/lib/selfmod';
import { deleteEnvVar, listEnvNames, triggerRedeploy, upsertEnvVars } from '@/lib/vercel';

export const runtime = 'nodejs';
export const maxDuration = 60;

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const TOKEN_NAMES = ['SELFMOD_GITHUB_TOKEN', 'SELFMOD_VERCEL_TOKEN'] as const;

function canManage(): boolean {
  return Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID);
}

async function savedNames(): Promise<string[] | null> {
  if (!canManage()) return null;
  try {
    return (await listEnvNames()).filter((n) => n.startsWith('SELFMOD_'));
  } catch {
    return null;
  }
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  return json({ ok: true, status: selfModStatus(), saved: await savedNames(), canManage: canManage() });
}

function badToken(v: unknown, label: string): string | null {
  if (typeof v !== 'string') return label + ' must be text.';
  const t = v.trim();
  if (t.length < 20 || t.length > 400 || /\s/.test(t)) return label + ' does not look like a token (20 to 400 characters, no spaces).';
  return null;
}

async function testConnection(): Promise<{ github: { ok: boolean; detail: string }; vercel: { ok: boolean; detail: string } }> {
  const out = { github: { ok: false, detail: '' }, vercel: { ok: false, detail: '' } };
  try {
    const cfg = selfModGithubConfig();
    const h = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cfg.token, 'X-GitHub-Api-Version': '2022-11-28' };
    const res = await fetch('https://api.github.com/repos/' + cfg.repo, { headers: h, signal: AbortSignal.timeout(20000) });
    if (!res.ok) {
      out.github.detail = res.status === 404 ? 'This token cannot see ' + cfg.repo + '. Create the token with access to that repository.' : 'GitHub answered ' + res.status + '.';
    } else {
      const repo = (await res.json()) as { full_name?: string; permissions?: { push?: boolean } };
      if (repo.full_name?.toLowerCase() !== cfg.repo.toLowerCase()) out.github.detail = 'GitHub returned a different repository than the pinned one.';
      else if (repo.permissions && repo.permissions.push !== true) out.github.detail = 'The token can read ' + cfg.repo + ' but cannot write. Give it Contents: Read and write.';
      else {
        out.github.ok = true;
        out.github.detail = 'Can access ' + cfg.repo + (repo.permissions ? ' with write access.' : '.');
        try {
          const list = await fetch('https://api.github.com/user/repos?per_page=100', { headers: h, signal: AbortSignal.timeout(20000) });
          if (list.ok) {
            const n = ((await list.json()) as unknown[]).length;
            if (n > 1) out.github.detail += ' Warning: this token can reach ' + n + ' repositories. For safety, create it for ' + cfg.repo + ' only.';
          }
        } catch {
          /* optional extra check */
        }
      }
    }
  } catch (e) {
    out.github.detail = redactSecrets(errMsg(e));
  }
  try {
    const cfg = selfModVercelConfig();
    const q = cfg.teamId ? '?teamId=' + encodeURIComponent(cfg.teamId) : '';
    const res = await fetch('https://api.vercel.com/v9/projects/' + encodeURIComponent(cfg.projectId) + q, { headers: { Authorization: 'Bearer ' + cfg.token }, signal: AbortSignal.timeout(20000) });
    if (res.ok) {
      const p = (await res.json()) as { name?: string };
      out.vercel.ok = true;
      out.vercel.detail = 'Can access the Vercel project' + (p.name ? ' "' + p.name + '"' : '') + ' this app runs in.';
    } else {
      out.vercel.detail = res.status === 403 || res.status === 404 ? 'This token cannot access this app\'s Vercel project. Create it in the same team (Vercel > Settings > Tokens).' : 'Vercel answered ' + res.status + '.';
    }
  } catch (e) {
    out.vercel.detail = redactSecrets(errMsg(e));
  }
  return out;
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;

  let body: { action?: unknown; githubToken?: unknown; vercelToken?: unknown; repo?: unknown; redeploy?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.action === 'test') {
    const st = selfModStatus();
    if (!st.ready) return json({ ok: false, code: 'not-ready', message: 'Not live yet. Missing: ' + st.missing.join(', ') + '. If you just saved them, redeploy and try again.' }, 409);
    return json({ ok: true, ...(await testConnection()) });
  }

  if (!canManage()) return json({ ok: false, code: 'not-configured', message: 'VERCEL_TOKEN is not set, so the app cannot save these for you. Add them in Vercel by hand.' }, 400);

  const vars: Record<string, string> = {};
  if (body.githubToken !== undefined && body.githubToken !== '') {
    const bad = badToken(body.githubToken, 'The GitHub token');
    if (bad) return json({ ok: false, code: 'bad-token', message: bad }, 400);
    vars.SELFMOD_GITHUB_TOKEN = (body.githubToken as string).trim();
  }
  if (body.vercelToken !== undefined && body.vercelToken !== '') {
    const bad = badToken(body.vercelToken, 'The Vercel token');
    if (bad) return json({ ok: false, code: 'bad-token', message: bad }, 400);
    vars.SELFMOD_VERCEL_TOKEN = (body.vercelToken as string).trim();
  }
  if (body.repo !== undefined && body.repo !== '') {
    if (pinnedRepo().source === 'vercel-git') return json({ ok: false, code: 'pinned', message: 'The repository is pinned to this app\'s own repository by Vercel and cannot be changed.' }, 400);
    if (typeof body.repo !== 'string' || !REPO_RE.test(body.repo.trim())) return json({ ok: false, code: 'bad-repo', message: 'Use the form owner/name.' }, 400);
    vars.SELFMOD_GITHUB_REPO = body.repo.trim();
  }
  if (Object.keys(vars).length === 0) return json({ ok: false, code: 'bad-request', message: 'Nothing to save.' }, 400);

  try {
    await upsertEnvVars(vars, (n) => n !== 'SELFMOD_GITHUB_REPO');
  } catch (e) {
    return json({ ok: false, code: 'vercel-error', message: redactSecrets(errMsg(e)) }, 502);
  }
  const redeploy = body.redeploy === true ? await triggerRedeploy() : null;
  return json({ ok: true, saved: Object.keys(vars), redeploy });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  if (!canManage()) return json({ ok: false, code: 'not-configured', message: 'VERCEL_TOKEN is not set, so the app cannot remove these for you.' }, 400);
  let redeployAfter = false;
  try {
    redeployAfter = ((await req.json()) as { redeploy?: unknown }).redeploy === true;
  } catch {
    /* body is optional */
  }
  try {
    for (const name of TOKEN_NAMES) await deleteEnvVar(name);
  } catch (e) {
    return json({ ok: false, code: 'vercel-error', message: redactSecrets(errMsg(e)) }, 502);
  }
  const redeploy = redeployAfter ? await triggerRedeploy() : null;
  return json({ ok: true, removed: [...TOKEN_NAMES], redeploy });
}
