// Connectors Mode (D1, D2, D4): the two mode switches, the per-connection on/off list and the @ mention syntax.
// Pure code, no imports: used by the browser (menus) and by the server (enforcement).

export interface ConnectorControls {
  /** Built-In Connectors Mode: GitHub, Vercel, Web, Make, n8n, your custom webhooks and MCP servers. */
  builtin: boolean;
  /** Zapier Mode: only the Zapier connection. */
  zapier: boolean;
  /** Individual connections switched off (their keys and settings stay saved). */
  off: string[];
}

export const DEFAULT_CONTROLS: ConnectorControls = { builtin: true, zapier: true, off: [] };

const ID = /^(?:[a-z0-9_]{1,30}|custom:[a-z0-9_]{1,30}|mcp:[a-z0-9]{1,20})$/;

/** Safe to call with anything the browser sent. Missing or odd values keep the defaults (everything on). */
export function normalizeControls(raw: unknown): ConnectorControls {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const off = Array.isArray(r.off) ? [...new Set(r.off.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 100) : [];
  return { builtin: r.builtin !== false, zapier: r.zapier !== false, off };
}

/** Which mode a connection belongs to. */
export function modeOf(id: string): 'builtin' | 'zapier' {
  return id === 'zapier' ? 'zapier' : 'builtin';
}

/** One question the server asks before it hands any connection's tools to the model. */
export function connectorAllowed(id: string, c: ConnectorControls): boolean {
  if (c.off.includes(id)) return false;
  return modeOf(id) === 'zapier' ? c.zapier : c.builtin;
}

export function whyBlocked(id: string, c: ConnectorControls): string | null {
  if (c.off.includes(id)) return 'switched off';
  if (modeOf(id) === 'zapier' && !c.zapier) return 'Zapier Mode is off';
  if (modeOf(id) === 'builtin' && !c.builtin) return 'Built-In Connectors Mode is off';
  return null;
}

const MENTION = /(^|\s)@((?:custom|mcp):[a-z0-9_]{1,30}|github|vercel|web|make|n8n|zapier)(?=\s|$|[.,;:!?)])/gi;

/** `@github fix the readme` -> ['github'] */
export function extractMentions(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(MENTION)) {
    const id = m[2].toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return out.slice(0, 8);
}

/** Server side: only well-formed ids from the browser. */
export function cleanMentions(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 8) : [];
}
