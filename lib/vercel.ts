import { redactSecrets } from './security';

export interface VercelCfg {
  token: string;
  projectId: string;
  teamId?: string;
}

export function vercelConfig(): VercelCfg {
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  if (!token) throw new Error('Vercel is not configured: set VERCEL_TOKEN.');
  if (!projectId) throw new Error('VERCEL_PROJECT_ID is missing. It is provided automatically on Vercel deployments.');
  const teamId = process.env.VERCEL_TEAM_ID || undefined;
  return { token, projectId, teamId };
}

async function vfetch(path: string, init: { method?: string; body?: string } = {}, given?: VercelCfg): Promise<unknown> {
  const cfg = given ?? vercelConfig();
  const sep = path.includes('?') ? '&' : '?';
  const url = 'https://api.vercel.com' + path + (cfg.teamId ? sep + 'teamId=' + encodeURIComponent(cfg.teamId) : '');
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    body: init.body,
    headers: { Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error('Vercel ' + res.status + ': ' + redactSecrets(text).slice(0, 300));
  return text ? (JSON.parse(text) as unknown) : null;
}

export async function listEnvNames(): Promise<string[]> {
  const cfg = vercelConfig();
  const data = (await vfetch('/v9/projects/' + encodeURIComponent(cfg.projectId) + '/env')) as { envs?: { key: string }[] } | null;
  const names = new Set<string>();
  for (const e of data?.envs ?? []) names.add(e.key);
  return [...names].sort();
}

/** Create or replace env vars. Secrets are stored as Vercel "sensitive" variables (write-only). */
export async function upsertEnvVars(vars: Record<string, string>, isSecret: (name: string) => boolean): Promise<void> {
  const cfg = vercelConfig();
  const body = Object.entries(vars).map(([key, value]) => ({
    key,
    value,
    type: isSecret(key) ? 'sensitive' : 'plain',
    target: ['production', 'preview'],
  }));
  if (body.length === 0) return;
  await vfetch('/v10/projects/' + encodeURIComponent(cfg.projectId) + '/env?upsert=true', { method: 'POST', body: JSON.stringify(body) });
}

export interface RedeployResult {
  ok: boolean;
  method: 'hook' | 'api' | 'none';
  detail: string;
}

/** With an explicit cfg (the Self-Modifier connection) the generic deploy hook is never used. */
export async function triggerRedeploy(given?: VercelCfg): Promise<RedeployResult> {
  const hook = given ? undefined : process.env.VERCEL_DEPLOY_HOOK_URL;
  try {
    if (hook) {
      const res = await fetch(hook, { method: 'POST', signal: AbortSignal.timeout(20000) });
      return { ok: res.ok, method: 'hook', detail: res.ok ? 'Deploy hook triggered.' : 'Deploy hook returned ' + res.status };
    }
    const cfg = given ?? vercelConfig();
    const deploymentId = process.env.VERCEL_DEPLOYMENT_ID;
    if (!deploymentId) return { ok: false, method: 'none', detail: 'No deploy hook and no current deployment id available.' };
    const body = {
      name: 'hybrid-ai-agent',
      project: cfg.projectId,
      deploymentId,
      target: process.env.VERCEL_ENV === 'production' ? 'production' : undefined,
    };
    await vfetch('/v13/deployments?forceNew=1', { method: 'POST', body: JSON.stringify(body) }, cfg);
    return { ok: true, method: 'api', detail: 'Redeploy started through the Vercel API.' };
  } catch (e) {
    return { ok: false, method: 'none', detail: redactSecrets(e instanceof Error ? e.message : String(e)) };
  }
}

export interface DeploymentSummary {
  id: string;
  url: string;
  state: string;
  created: number;
  commit: string;
}

export async function latestDeployments(limit = 3, given?: VercelCfg): Promise<DeploymentSummary[]> {
  const cfg = given ?? vercelConfig();
  const data = (await vfetch('/v6/deployments?projectId=' + encodeURIComponent(cfg.projectId) + '&limit=' + limit, {}, cfg)) as {
    deployments?: { uid: string; url?: string; state?: string; readyState?: string; created?: number; meta?: Record<string, string> }[];
  } | null;
  return (data?.deployments ?? []).map((d) => ({
    id: d.uid,
    url: d.url ? 'https://' + d.url : '',
    state: d.state ?? d.readyState ?? 'UNKNOWN',
    created: d.created ?? 0,
    commit: d.meta?.githubCommitMessage ?? '',
  }));
}

export async function deploymentLogLines(deploymentId: string, maxLines = 60, given?: VercelCfg): Promise<string[]> {
  const data = (await vfetch('/v3/deployments/' + encodeURIComponent(deploymentId) + '/events?limit=300&direction=backward', {}, given)) as unknown;
  const events = Array.isArray(data) ? (data as { text?: string; payload?: { text?: string } }[]) : [];
  const lines = events
    .map((e) => e.text ?? e.payload?.text ?? '')
    .filter((t) => t.length > 0)
    .reverse();
  return lines.slice(-maxLines).map((l) => redactSecrets(l).slice(0, 400));
}

/* ------------------------ environment variable management ------------------------ */

export interface EnvVarInfo {
  key: string;
  type: string;
  targets: string[];
  /** Only plain variables expose their value. Sensitive and encrypted values are never read back. */
  value: string | null;
  updatedAt: number;
  comment: string;
}

interface RawEnv {
  id: string;
  key: string;
  type?: string;
  value?: string;
  target?: string[] | string;
  updatedAt?: number;
  createdAt?: number;
  comment?: string;
}

async function rawEnvs(): Promise<RawEnv[]> {
  const cfg = vercelConfig();
  const data = (await vfetch('/v9/projects/' + encodeURIComponent(cfg.projectId) + '/env', {}, cfg)) as { envs?: RawEnv[] } | null;
  return data?.envs ?? [];
}

/** Every variable of this Vercel project, one row per name (targets merged). Never decrypts anything. */
export async function listEnvDetailed(): Promise<EnvVarInfo[]> {
  const byKey = new Map<string, EnvVarInfo>();
  for (const e of await rawEnvs()) {
    const targets = Array.isArray(e.target) ? e.target : e.target ? [e.target] : [];
    const prev = byKey.get(e.key);
    const updatedAt = e.updatedAt ?? e.createdAt ?? 0;
    if (!prev) {
      byKey.set(e.key, { key: e.key, type: e.type ?? 'plain', targets: [...new Set(targets)], value: e.type === 'plain' && typeof e.value === 'string' ? e.value : null, updatedAt, comment: e.comment ?? '' });
    } else {
      prev.targets = [...new Set([...prev.targets, ...targets])];
      if (updatedAt > prev.updatedAt) prev.updatedAt = updatedAt;
    }
  }
  return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** Create the variable or replace its value (production + preview). */
export async function setEnvVar(key: string, value: string, type: 'plain' | 'sensitive'): Promise<void> {
  const cfg = vercelConfig();
  await vfetch(
    '/v10/projects/' + encodeURIComponent(cfg.projectId) + '/env?upsert=true',
    { method: 'POST', body: JSON.stringify([{ key, value, type, target: ['production', 'preview'] }]) },
    cfg,
  );
}

/** Removes every entry with this name. Returns how many entries were deleted. */
export async function deleteEnvVar(key: string): Promise<number> {
  const cfg = vercelConfig();
  const ids = (await rawEnvs()).filter((e) => e.key === key).map((e) => e.id);
  for (const id of ids) await vfetch('/v9/projects/' + encodeURIComponent(cfg.projectId) + '/env/' + encodeURIComponent(id), { method: 'DELETE' }, cfg);
  return ids.length;
}
