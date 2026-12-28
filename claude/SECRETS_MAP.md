# Secrets map (NAMES ONLY, never values)

| Place | Names | Notes |
|---|---|---|
| Vercel env (project `hybrid-ai-agent`) | `APP_PASSWORD`, model keys, `GITHUB_TOKEN`, `GITHUB_REPO`, `VERCEL_TOKEN`, `TAVILY_API_KEY`, `EDITH_KV_URL`, `EDITH_KV_TOKEN`, Google client names | Full list: `.env.example` and `lib/connectors/registry.ts` |
| Cloudflare Worker `edith-durable` | `EDITH_KV_TOKEN` (equal to the Vercel one), D1 binding `DB` | `workers/durable-kv/` |
| Phone (`~/.edith-runner/env`) | `CLI_BRIDGE_SECRET`, `EDITH_RUNNER_CALLBACK_SECRET`, `EDITH_CLI_TOKEN` | Made by `runner/bootstrap.sh`; `edith pair` hands them to the app |

The owner pastes a GitHub token into the chat: use it for the session only. Rotate by changing every place that lists the name, then redeploy.
