# EDITH durable storage Worker (free, deployed)

A tiny Cloudflare Worker in front of one D1 database. EDITH's Vercel functions use it to keep small shared state (T10: provider cooldowns) that survives across instances.
It only knows five operations (`get`, `put`, `delete`, `list`, `health`) and cannot run free-form SQL, so its secret cannot drop tables.

## Deployed on 2026-12-21 (owner's Cloudflare account)
- Worker `edith-durable` at `https://edith-durable.baddie-angelasolos.workers.dev` (workers.dev subdomain `baddie-angelasolos`).
- D1 database `edith-durable`, id `5b3c2f53-6cd9-45b9-bd86-b6b8099591a7`, bound as `DB`. The table `kv` is created on first use.
- Secret `EDITH_KV_TOKEN` on the Worker, and the same value in Vercel as `EDITH_KV_TOKEN` (sensitive). `EDITH_KV_URL` in Vercel holds the address above.
- Free plan limits checked 2026-12-21: 500 MB per database, 5 million rows read and 100,000 rows written per day (D1 queries fail after that until 00:00 UTC), 100,000 Worker requests per day.

## Contract
`POST {EDITH_KV_URL}/kv` with `Authorization: Bearer {EDITH_KV_TOKEN}` and a JSON body:
- `{ "op": "get", "key": "a/b" }` -> `{ "ok": true, "item": { "key", "value", "updatedAt" } | null }`
- `{ "op": "put", "key": "a/b", "value": "text" }` -> `{ "ok": true, "updatedAt": 123 }`
- `{ "op": "delete", "key": "a/b" }` -> `{ "ok": true, "deleted": true | false }`
- `{ "op": "list", "prefix": "a/", "limit": 100 }` -> `{ "ok": true, "items": [{ "key", "updatedAt" }] }` (limit at most 500)
- `{ "op": "health" }` -> `{ "ok": true, "rowsRead": 1, "rowsWritten": 0 }`
Keys: 1-200 characters, letters, digits and `. _ : / -`, no `..`. Values: text, at most 500,000 bytes. Errors: `{ "ok": false, "error": "..." }` with status 400, 401, 404, 405, 413, 500 or 503.

## Change or redeploy
Edit `worker.mjs`, then `npx wrangler deploy` in this folder (needs a Cloudflare login), or upload it through the Cloudflare API with the D1 binding `DB` and the secret `EDITH_KV_TOKEN` kept (a plain upload without `keep_bindings` drops them).
To rotate the secret: set a new `EDITH_KV_TOKEN` on the Worker and the same value in Vercel, then redeploy Vercel.
The adapter on the Vercel side is `lib/durable/store.ts` (`WorkerStore`); the Worker's logic is tested in `tests/durable.test.ts`.
