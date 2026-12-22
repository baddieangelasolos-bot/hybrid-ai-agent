# HANDOVER (where things stand; refresh at every "update the claude folder")

As of: 2026-12-20 (work done 2026-12-14 to 2026-12-20). Last feature commit before the claude folder existed: `07b26db` (glass look). Use `git log --oneline | head -5` for the real latest. Live: https://hybrid-ai-agent.vercel.app, production READY at that commit. Rollback tag of the old v20 state: `pre-upgrade-v20` (`606c7a0`).

## What EDITH is (one paragraph)
A private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Password login. Ten specialist agents with failover chains across free model providers (Google AI Studio, Groq, Mistral, SambaNova, NVIDIA NIM, DeepSeek, Kilo Gateway, OpenRouter, Experiential Labs, optional Local Brain on the owner's computer). Whiteboard (= memory), Connectors (GitHub, Vercel, Web, Make, n8n, Zapier, custom webhooks, MCP), Knowledge (own documents with free embeddings), Health page with a switch per provider. Details: `BLUEPRINT.md`.

## Done and live (all on `main`, tested locally; see TODO.md for details and "not tested" notes)
T01 live Health fixes (dead models removed) | T06 baseline, tool loop proven | T07 memory save verified (write + read-back, runs in the browser) | T08 error classes (billing/invalid), failed Test stays red, pricing note on every model | T08b on/off switch per provider | T12 `lib/safe-fetch.ts` | T14-T17 Connectors Mode (`@` picker, Zapier, Built-In/Zapier modes, per-connection switch, server-enforced) | T20 Local Brain | T19 NVIDIA provider + 4 models | T36 research (Tavily/SearXNG/Wikipedia + reader) | T38 voice/image audit + image hardening | T39 memory categories and relevant retrieval | T41 `skills/` folder + `findSkills` tool + Cloudflare Worker source | T42 Knowledge (RAG) | T43 glass look + Glass/High-contrast switches | T40 Hybrid SDK bridges (registry of the 11 SDKs, native flow/guard/structured/pyworker modules, Delegate tool for the Lead; no new package) | T05 partly (unused field removed) | T44 partly (README + blueprint kept current).
Checks at hand-over: 89 unit tests (`npx tsx --test tests/*.test.ts`) and 7 browser scripts in `e2e/` all green locally.

## Partly done (exactly what is left)
- T19 NVIDIA: owner must add a free key (build.nvidia.com) in Connectors, then check Health which of the 4 models are Ready. Official NVIDIA skills/blueprints/CLI not inspected yet.
- T20 Local Brain: built and tested with fakes; owner has not tried a real Ollama + tunnel.
- T41: Cloudflare Worker not deployed (owner steps in `workers/skills/README.md`); free CLIs not started (need the phone runner, T26+).
- T05: file splits (AppProviders, ConnectorsDrawer, failover, etc.), CI changes (`.github` protected), Privacy/Terms rename question.
- T04: polish for pages not yet screenshot-checked (Connectors drawer, settings sub-pages, MessageView, approval modal, StudyCards), light theme on every page, real-phone performance.
- T12: `lib/mcp.ts` still uses the older URL guard.
- T09: durable storage is live in the owner's Cloudflare (Worker `edith-durable` + D1 `edith-durable`, Vercel env `EDITH_KV_URL`/`EDITH_KV_TOKEN`); nothing in the app uses it yet (T10 is next); not tested live from the sandbox.
- T40: Eve not adopted (waits for Q3 and T21); Python worker service not built (client + contract only, `workers/python-agents/README.md`); Delegate not yet tried on a live model. Claude Agent SDK is not MIT (Anthropic Commercial Terms) so it is not added.
- T44: final docs pass at the end.

## Blocked (waiting for the owner) and what to ask, ONE at a time
- Q3 free durable database (I recommend after checking current free plans: e.g. Cloudflare D1/KV or a free Postgres): blocks T09, T10, T21-T25, T29, T37.
- Q6 yes to edit protected files (`lib/auth.ts` rate limit T13, `.github` CI T11/T05).
- Q1 may the phone runner run model-proposed commands after approval (T26-T35).
- Q5 rename Privacy/Terms pages to EDITH?
- Q8 owner-side steps (Cloudflare, Termux, Ollama): give exact steps, never ask for secrets in chat.
- T02/T03: owner to test PWA install and one real chat ("remember that I like short answers"; a note on the Whiteboard that EDITH follows).
Q2 (DeepSeek) is decided: keep it, with its switch (it has no balance, so it fails and the chain moves on).

## Free tasks you can start now (no owner input), in this order
T04 polish pass, T05 file splits and housekeeping, T44 final docs pass. Then everything else is blocked above.

## Known facts and surprises (save yourself time)
- Live Health (owner's recording, 2026-12-16): Mistral Large 4 is "Not available" because the owner's free key does not have that preview model (the id is valid; it is skipped automatically). GPT-6 Luna needs a card: removed. DeepSeek has no balance. `deepseek-v4.1-flash-1017` (Experiential Labs) is untested.
- The sandbox cannot open the live site; use Vercel MCP or ask for screenshots/recordings.
- Playwright tests fake the chat stream; see RULES.md section 4.
- Stale local `main` trap: always branch from `origin/main`.
- Sidebar now has Knowledge; Connectors drawer has the mode switches at the top.
- The owner pasted new GitHub tokens in chat several times (old ones expire). Always ask for a fresh one if a push returns 401.

## Owner-side pending list (for the next report, only what applies)
1. NVIDIA key. 2. Try Local Brain with Ollama (optional). 3. Test install + one real chat. 4. Answer Q3 and Q6 when asked. 5. Optionally deploy the skills Worker.
