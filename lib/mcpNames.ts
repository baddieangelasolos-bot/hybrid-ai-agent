/** Names shared by the server (lib/mcp.ts) and the browser (connector screen). No Node-only imports here. */
export const MCP_PREFIX = 'CUSTOM_MCPSRV_';
export const MCP_ID_RE = /^[a-z0-9]{1,20}$/;
/** Both names match the existing "CUSTOM_*_URL / CUSTOM_*_KEY" rule, so they are stored write-only (never shown back). */
export const mcpEnvNames = (id: string) => ({ url: MCP_PREFIX + id.toUpperCase() + '_URL', token: MCP_PREFIX + id.toUpperCase() + '_KEY' });
/** A connector name becomes an id: letters and numbers only, at most 20. */
export const mcpIdFrom = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
