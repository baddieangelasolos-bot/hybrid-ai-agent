// The phone pairs itself (`edith pair`): its secrets are stored encrypted in durable storage, so nothing is copied into Vercel.
// Variables set in Vercel, if any, still win.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getDurableStore, type DurableStore } from '../durable/store';

export interface RunnerSecrets { bridgeSecret: string; callbackSecret: string; cliToken: string }
export interface RunnerConfig extends RunnerSecrets { bridgeUrl: string }
type Env = Record<string, string | undefined>;

const KEY = 'runner/pairing';
export const URL_KEY = 'runner/url';
/** Only Cloudflare quick tunnels may be announced by the phone; any other address must be set by hand in Vercel. */
export const TUNNEL_RE = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/;

const cipherKey = (env: Env) => (env.APP_PASSWORD && env.EDITH_KV_TOKEN ? createHash('sha256').update('edith-pair\n' + env.APP_PASSWORD + '\n' + env.EDITH_KV_TOKEN).digest() : null);

export async function savePairing(db: DurableStore, s: RunnerSecrets, env: Env = process.env): Promise<boolean> {
  const key = cipherKey(env);
  if (!key) return false;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(s), 'utf8'), c.final()]);
  return (await db.put(KEY, [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join(':'))).ok;
}

export async function loadRunnerConfig(env: Env = process.env, db: DurableStore | null = getDurableStore(env)): Promise<RunnerConfig> {
  let stored: Partial<RunnerSecrets> = {};
  let url = '';
  const key = cipherKey(env);
  if (db) {
    const [p, u] = await Promise.all([db.get(KEY), db.get(URL_KEY)]);
    if (u.ok && u.value && TUNNEL_RE.test(u.value.value)) url = u.value.value;
    if (key && p.ok && p.value) {
      try {
        const [iv, tag, data] = p.value.value.split(':').map((x) => Buffer.from(x, 'base64'));
        const d = createDecipheriv('aes-256-gcm', key, iv);
        d.setAuthTag(tag);
        stored = JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
      } catch { /* the password changed since pairing: pair again */ }
    }
  }
  const pick = (name: string, v?: string) => env[name]?.trim() || v || '';
  return {
    bridgeSecret: pick('CLI_BRIDGE_SECRET', stored.bridgeSecret),
    callbackSecret: pick('EDITH_RUNNER_CALLBACK_SECRET', stored.callbackSecret),
    cliToken: pick('EDITH_CLI_TOKEN', stored.cliToken),
    bridgeUrl: pick('CLI_BRIDGE_URL', url),
  };
}
