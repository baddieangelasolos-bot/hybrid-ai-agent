import { requireAuth } from '@/lib/auth';
import { knownEnvNames } from '@/lib/connectors/registry';
import { errMsg, json } from '@/lib/http';
import { envIsSecret, redactSecrets } from '@/lib/security';
import { deleteEnvVar, listEnvDetailed, setEnvVar, triggerRedeploy } from '@/lib/vercel';

export const runtime = 'nodejs';
export const maxDuration = 60;

const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
/** Names Vercel or the runtime own: changing them would break the deployment. */
const RESERVED = /^(VERCEL_(?!TOKEN$|TEAM_ID$|DEPLOY_HOOK_URL$)|NEXT_RUNTIME$|NODE_ENV$|NODE_OPTIONS$|PORT$|AWS_|LAMBDA_|TZ$)/;
/** Changing or deleting these can lock you out, so the app asks for an explicit confirmation first. */
/** Names that look like secrets are stored as write-only "sensitive" variables by default. */
const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|COOKIE|WEBHOOK|HOOK_URL|^CUSTOM_)/i;
const DANGEROUS = new Set(['APP_PASSWORD', 'SESSION_SECRET', 'VERCEL_TOKEN', 'VERCEL_TEAM_ID']);

function configured(): boolean {
  return Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID);
}

function checkName(key: unknown): { ok: true; key: string } | { ok: false; res: Response } {
  if (typeof key !== 'string' || !NAME_RE.test(key)) {
    return { ok: false, res: json({ ok: false, code: 'bad-name', message: 'Names use letters, numbers and underscores only, and cannot start with a number.' }, 400) };
  }
  if (RESERVED.test(key)) {
    return { ok: false, res: json({ ok: false, code: 'reserved-name', message: key + ' is managed by Vercel and cannot be changed here.' }, 400) };
  }
  return { ok: true, key };
}

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  if (!configured()) {
    return json({ ok: true, configured: false, vars: [], message: 'Add VERCEL_TOKEN in Vercel once (Project > Settings > Environment Variables), redeploy, and this page will manage every variable for you.' });
  }
  try {
    const vars = (await listEnvDetailed()).map((v) => ({ ...v, live: Boolean(process.env[v.key]), dangerous: DANGEROUS.has(v.key) }));
    return json({ ok: true, configured: true, vars, syncedAt: Date.now() });
  } catch (e) {
    return json({ ok: false, code: 'vercel-error', message: redactSecrets(errMsg(e)) }, 502);
  }
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  if (!configured()) return json({ ok: false, code: 'not-configured', message: 'VERCEL_TOKEN is not set, so variables cannot be changed from the app.' }, 400);

  let body: { action?: unknown; key?: unknown; value?: unknown; type?: unknown; confirm?: unknown; redeploy?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }

  if (body.action === 'redeploy') return json({ ok: true, redeploy: await triggerRedeploy() });

  const name = checkName(body.key);
  if (!name.ok) return name.res;
  if (typeof body.value !== 'string' || body.value.trim().length === 0 || body.value.length > 8000) {
    return json({ ok: false, code: 'bad-value', message: 'Give a value (1 to 8000 characters).' }, 400);
  }
  if (DANGEROUS.has(name.key) && body.confirm !== true) {
    return json({ ok: false, code: 'needs-confirm', needsConfirm: true, message: name.key + ' can lock you out if it is wrong. Confirm to continue.' }, 409);
  }
  const looksSecret = SECRET_NAME.test(name.key) || (knownEnvNames().has(name.key) && envIsSecret(name.key));
  const type = body.type === 'plain' || body.type === 'sensitive' ? body.type : looksSecret ? 'sensitive' : 'plain';
  try {
    await setEnvVar(name.key, body.value.trim(), type);
  } catch (e) {
    return json({ ok: false, code: 'vercel-error', message: redactSecrets(errMsg(e)) }, 502);
  }
  const redeploy = body.redeploy === true ? await triggerRedeploy() : null;
  return json({ ok: true, key: name.key, type, redeploy });
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  if (!configured()) return json({ ok: false, code: 'not-configured', message: 'VERCEL_TOKEN is not set, so variables cannot be changed from the app.' }, 400);

  let body: { key?: unknown; confirm?: unknown; redeploy?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  const name = checkName(body.key);
  if (!name.ok) return name.res;
  if (DANGEROUS.has(name.key) && body.confirm !== true) {
    return json({ ok: false, code: 'needs-confirm', needsConfirm: true, message: 'Deleting ' + name.key + ' can lock you out. Confirm to continue.' }, 409);
  }
  try {
    const removed = await deleteEnvVar(name.key);
    if (removed === 0) return json({ ok: false, code: 'not-found', message: name.key + ' does not exist in the Vercel project.' }, 404);
    const redeploy = body.redeploy === true ? await triggerRedeploy() : null;
    return json({ ok: true, key: name.key, removed, redeploy });
  } catch (e) {
    return json({ ok: false, code: 'vercel-error', message: redactSecrets(errMsg(e)) }, 502);
  }
}
