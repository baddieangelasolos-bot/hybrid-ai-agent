import { requireAuth } from '@/lib/auth';
import { errMsg, json } from '@/lib/http';
import { listMcpServers, MCP_ID_RE, McpClient, type McpServerCfg } from '@/lib/mcp';
import { redactSecrets } from '@/lib/security';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Never returns the address itself (it may contain a key): only the host. */
const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
};

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  return json({ ok: true, servers: listMcpServers().map((s) => ({ id: s.id, host: hostOf(s.url), hasToken: Boolean(s.token) })) });
}

/** Test a server before saving it ({url, token}) or a saved one ({id}). Returns its tool list. */
export async function POST(req: Request): Promise<Response> {
  const denied = await requireAuth(req);
  if (denied) return denied;
  let body: { id?: unknown; url?: unknown; token?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, code: 'bad-request', message: 'Invalid JSON body.' }, 400);
  }
  let cfg: McpServerCfg;
  if (typeof body.url === 'string' && body.url.trim()) {
    cfg = { id: 'test', url: body.url.trim().slice(0, 2000), token: typeof body.token === 'string' && body.token.trim() ? body.token.trim().slice(0, 4000) : undefined };
  } else if (typeof body.id === 'string' && MCP_ID_RE.test(body.id)) {
    const found = listMcpServers().find((s) => s.id === body.id);
    if (!found) return json({ ok: false, code: 'not-found', message: 'That MCP server is not configured on the server yet. If you just saved it, wait for the redeploy to finish.' }, 404);
    cfg = found;
  } else {
    return json({ ok: false, code: 'bad-request', message: 'Give a server address (url) or a saved server id.' }, 400);
  }
  const t0 = Date.now();
  const client = new McpClient(cfg, { timeoutMs: 15000 });
  try {
    await client.connect();
    const tools = await client.listTools();
    return json({ ok: true, name: client.server.name ?? null, version: client.server.version ?? null, ms: Date.now() - t0, tools: tools.map((t) => ({ name: t.name, description: t.description.slice(0, 300), readOnly: t.readOnly })) });
  } catch (e) {
    return json({ ok: false, code: 'mcp-error', message: redactSecrets(errMsg(e)), ms: Date.now() - t0 });
  } finally {
    void client.close();
  }
}
