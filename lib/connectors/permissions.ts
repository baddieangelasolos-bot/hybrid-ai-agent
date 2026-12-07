import type { Permission } from '../types';
import { CONNECTORS } from './registry';

const RANK: Record<Permission, number> = { always: 0, ask: 1, blocked: 2 };

export function normalizePermission(value: unknown): Permission | null {
  return value === 'always' || value === 'ask' || value === 'blocked' ? value : null;
}

export function strictest(a: Permission, b: Permission): Permission {
  return RANK[a] >= RANK[b] ? a : b;
}

/**
 * The client may only make a connector stricter than the server default, never looser.
 * Unknown custom connectors default to 'ask'.
 */
export function resolvePermissions(client: Record<string, unknown> | undefined): Record<string, Permission> {
  const out: Record<string, Permission> = {};
  for (const c of CONNECTORS) {
    const requested = normalizePermission(client?.[c.id]);
    out[c.id] = requested ? strictest(requested, c.defaultPermission) : c.defaultPermission;
  }
  if (client) {
    for (const key of Object.keys(client)) {
      if (/^custom:[a-z0-9_]{1,30}$/.test(key)) {
        const requested = normalizePermission(client[key]);
        out[key] = requested ? strictest(requested, 'ask') : 'ask';
      } else if (/^mcp:[a-z0-9]{1,20}$/.test(key)) {
        // MCP servers default to "ask". The user may allow a server; write tools still always ask (see buildToolsFor).
        out[key] = normalizePermission(client[key]) ?? 'ask';
      }
    }
    // Per-tool settings ("github/pushToGitHubRepo", "mcp:notion/search"): a tool can be made stricter than its connector, never looser.
    for (const key of Object.keys(client)) {
      const m = key.match(/^(mcp:[a-z0-9]{1,20}|[a-z0-9_]{1,30})\/([A-Za-z0-9_.-]{1,128})$/);
      if (!m) continue;
      const requested = normalizePermission(client[key]);
      if (!requested) continue;
      if (m[1].startsWith('mcp:')) {
        out[key] = requested;
        continue;
      }
      const base = out[m[1]];
      if (base === undefined || !CONNECTORS.find((c) => c.id === m[1])?.tools.some((t) => t.name === m[2])) continue;
      out[key] = strictest(requested, base);
    }
  }
  return out;
}
