import test from 'node:test';
import assert from 'node:assert/strict';
import { McpClient } from '../lib/mcp';
import type { safeFetch } from '../lib/safe-fetch';

test('MCP keeps the session id, reads SSE replies and never follows redirects', async () => {
  const seen: Array<{ session?: string; redirects?: number }> = [];
  const fetcher = (async (url: string, o: Parameters<typeof safeFetch>[1] = {}) => {
    seen.push({ session: o.headers?.['Mcp-Session-Id'], redirects: o.maxRedirects });
    const req = JSON.parse(o.body ?? '{}') as { id?: number; method?: string };
    const result = req.method === 'tools/list' ? { tools: [{ name: 'ping' }] } : { serverInfo: { name: 'mock' } };
    return { ok: true, status: 200, url, contentType: 'text/event-stream', text: 'event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: req.id, result }) + '\n\n', truncated: false, headers: { 'mcp-session-id': 's1' } };
  }) as unknown as typeof safeFetch;
  const client = new McpClient({ url: 'https://93.184.216.34/mcp', name: 'mock' } as never, { fetcher });
  await client.connect();
  assert.equal((await client.listTools())[0].name, 'ping');
  assert.equal(seen.at(-1)?.session, 's1');
  assert.ok(seen.every((c) => c.redirects === 0));
});
