import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { latestDeployments } from '@/lib/vercel';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Real verification for coding-session push/deploy status changes. A session may only
 * move to "pushed" or "deployed" when this endpoint confirms the operation from actual
 * provider output; otherwise the client must keep the previous status.
 */
export async function POST(req: Request): Promise<Response> {
  const denied = requireAuth(req);
  if (denied) return denied;

  let body: { provider?: unknown; repo?: unknown; branch?: unknown; baseCommit?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.provider === 'github') {
    const repo = typeof body.repo === 'string' ? body.repo.trim() : '';
    const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
    const baseCommit = typeof body.baseCommit === 'string' ? body.baseCommit.trim() : '';
    const token = process.env.SELFMOD_GITHUB_TOKEN;
    if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return json({ ok: false, code: 'bad-request', message: 'repo must be owner/name.' }, 400);
    if (!branch) return json({ ok: false, code: 'bad-request', message: 'branch is required.' }, 400);
    if (!token) return json({ ok: false, code: 'not-configured', message: 'SELFMOD_GITHUB_TOKEN is not set, so the push cannot be verified automatically.' }, 409);
    try {
      const res = await fetch('https://api.github.com/repos/' + repo + '/branches/' + encodeURIComponent(branch), {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) return json({ ok: false, code: 'github-error', message: 'GitHub returned HTTP ' + res.status + ' for ' + repo + '@' + branch + '.' }, 502);
      const data = (await res.json()) as { commit?: { sha?: string } };
      const sha = data.commit?.sha ?? null;
      return json({ ok: true, verified: Boolean(sha && sha !== baseCommit), sha, baseCommit: baseCommit || null });
    } catch (e) {
      return json({ ok: false, code: 'network', message: errMsg(e) }, 502);
    }
  }

  if (body.provider === 'vercel') {
    try {
      const deploys = await latestDeployments(1);
      const latest = deploys[0] ?? null;
      return json({ ok: true, verified: latest?.state === 'READY', deployment: latest });
    } catch (e) {
      return json({ ok: false, code: 'vercel-error', message: errMsg(e) }, 502);
    }
  }

  return json({ ok: false, code: 'bad-request', message: 'provider must be github or vercel.' }, 400);
}
