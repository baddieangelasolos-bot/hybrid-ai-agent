import { tool } from 'ai';
import { z } from 'zod';
import { webhookEnvFor } from '../connectors/registry';
import { errMsg } from '../http';
import { assertSafeWebhookUrl, redactSecrets } from '../security';
import { safeFetch } from '../safe-fetch';

export const callWebhookConnector = tool({
  description:
    'POST a JSON payload to a configured automation webhook. connectorId is "make", "n8n", "zapier" or "custom:<id>". Use only when the user asked for the automation.',
  inputSchema: z.object({
    connectorId: z.string().regex(/^(make|n8n|zapier|custom:[a-z0-9_]{1,30})$/),
    payload: z.record(z.string(), z.unknown()),
  }),
  execute: async ({ connectorId, payload }) => {
    try {
      const envNames = webhookEnvFor(connectorId);
      if (!envNames) return { ok: false, error: 'Unknown connector.' };
      const target = process.env[envNames.url];
      if (!target) return { ok: false, error: 'Connector is not configured (' + envNames.url + ' is missing).' };
      await assertSafeWebhookUrl(target);
      const body = JSON.stringify(payload);
      if (body.length > 100000) return { ok: false, error: 'Payload larger than 100 KB.' };
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const key = envNames.key ? process.env[envNames.key] : undefined;
      if (key) headers.Authorization = 'Bearer ' + key;
      // safeFetch re-checks the address at connection time (DNS rebinding) and never follows redirects here.
      const res = await safeFetch(target, { method: 'POST', headers, body, maxRedirects: 0, maxBytes: 200_000, timeoutMs: 20000 });
      return { ok: res.ok, status: res.status, response: redactSecrets(res.text).slice(0, 4000) };
    } catch (e) {
      return { ok: false, error: redactSecrets(errMsg(e)) };
    }
  },
});
