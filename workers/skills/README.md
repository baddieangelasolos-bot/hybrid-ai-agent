# EDITH skills Worker (optional, free)

Keeps a copy of `skills/` at Cloudflare's edge and returns only the skills that fit a task. Without it EDITH reads `skills/` straight from GitHub (works fine, a bit slower).

Owner steps (about 10 minutes, no card needed):
1. Cloudflare dashboard > Workers & Pages > KV > Create namespace `edith-skills`. Copy its id into `wrangler.toml` (`id = ...`).
2. In this folder: `npx wrangler deploy`
3. `npx wrangler secret put SKILLS_WORKER_KEY` and type a long random string.
4. First fill: `curl -X POST https://edith-skills.<your-subdomain>.workers.dev/sync -H "Authorization: Bearer <that key>"` (after that it refreshes every hour by itself).
5. In Vercel add `SKILLS_WORKER_URL` = the Worker address and `SKILLS_WORKER_KEY` = the same key. Redeploy.

Check: `GET /health` with the key returns `{"ok":true,"count":4}`.
