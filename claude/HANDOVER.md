# HANDOVER (where things stand; refresh at every "update the claude folder")

## START HERE (2026-12-28, chat migrated)
Read this block first; older notes below are history.

**Current product decisions**
- Agents are a team: the Lead (Auto) has everyday tools and `askTeam` (`lib/sdk/team.ts`). Replaces "one assistant, no agents".
- Every agent has a built-in method (`lib/playbooks.ts`). Skills in `skills/` (under 3000 characters each, `tests/skills.test.ts` checks).
- Owner wants a professional, creative interface and a SECOND full design pass after features are built.
- Owner wants direct clickable links, short plain replies, and the assistant to test the app itself.

**Last live test (production, 2026-12-28)**
- Login works; "17 times 23" answered in 9 s by Gemini 4 Hydrogen.
- Team request (commit ac4e3c5): finished after 273 s, team card shown, members timed out, NO game built.
- Fix pushed (08393be + 8ea092f): members give short notes (max 4 per request) and the Lead builds. **NOT VERIFIED LIVE** (test was stopped). Do this first.
- `/api/health`: GitHub token in the app is rejected (401), so in-app repo tools fail. Owner must set a new `GITHUB_TOKEN` in Vercel. Images: Cloudflare/Hugging Face keys not set (optional). Tavily, Vercel, Drive OK.

**How to test the live app**
- `EDITH_PASSWORD=... python3 e2e/live.py "message"`. The password and the GitHub token are NEVER written in this public repo.
- The chat container cannot resolve `*.vercel.app` unless the owner allows the domain in network settings. Otherwise a Vercel Sandbox desktop works but costs the owner's quota: use it only when needed, and close it after. Python there needs `python3.14-venv`; run headless, in the background, and poll.

**Next, in order**
1. Verify the team request live (card, then a game with Preview).
2. Health page check for why the Lead falls to slow models (Nemotron Ultra was seen).
3. Redesign: chat messages, sidebar, Settings, Health, History.
4. Unbuilt: notification center, coding sessions, browser agent, delete dead code, final docs/release check; then design pass 2.
5. Owner steps pending: phone setup (`runner/README.md` "Quick setup"), new `GITHUB_TOKEN` in Vercel, delete the token pasted in chat.


## DECISION 2026-12-27 (owner): AGENTS ARE BACK, AS A TEAM
This replaces the 2026-12-26 "one assistant, no agents" decision (text about it below is history).
The Lead (Auto) has the everyday tools itself and can call `askTeam` (`lib/sdk/team.ts`): up to 4 specialists, "relay" (each reads earlier work) or "parallel". Picking one agent by hand, custom agents and the Agents page are back.
Also wanted: a continually improved, professional interface. New layer: `app/styles/polish.css`; design skills in `skills/ui-design.md` and `skills/web-interface.md`.


As of: 2026-12-23 (two work sessions, 2026-12-14 to 2026-12-23). Code on `main` up to `3b89c2b` (use `git log --oneline | head -5` for the real latest). Live: https://hybrid-ai-agent.vercel.app. Rollback tag of the old v20 state: `pre-upgrade-v20` (`606c7a0`).
The owner said it is OK to work directly on `main` (no branch needed). They still want: test first, confirm Vercel production READY after each push.

## What EDITH is (one paragraph)
A private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Password login. Ten specialist agents with failover chains across free model providers (Google AI Studio, Groq, Mistral, SambaNova, NVIDIA NIM, DeepSeek, Kilo Gateway, OpenRouter, Experiential Labs, optional Local Brain on the owner's computer). Whiteboard (= memory), Connectors (GitHub, Vercel, Web, Make, n8n, Zapier, custom webhooks, MCP), Knowledge (own documents with free embeddings), Health page with a switch per provider. Details: `BLUEPRINT.md`.

## Done and live (all on `main`; see TODO.md for details and "not tested" notes)
T01, T06, T07, T08, T08b, T12 (safe-fetch), T14-T17 (Connectors Mode), T20 Local Brain (built), T36, T38, T39, T41 (skills folder; Worker not deployed), T42 Knowledge/RAG, T43 glass look.
This period: **T40** Hybrid SDK bridges (`lib/sdk/`, registry of the 11 SDKs, Delegate tool for the Lead) | **T04 part 1** (version label, whiteboard text, knowledge input, 2-line hints) | **T05 part 1** (AppProviders split into `ChatEngine` + `appContext` + `LoginScreen`; failover split into `failover-errors` + `failover-ledger`) | **T09** durable storage: Cloudflare D1 + Worker `edith-durable` + `lib/durable/store.ts` (get/put/putNew/cas/delete/list/health), Vercel env `EDITH_KV_URL`/`EDITH_KV_TOKEN` set, connector card "Durable storage" | CI now runs typecheck + unit tests + build | Privacy/Terms say EDITH.
**NEW, not on the phone yet: the phone runner `runner/`** (T26 + T27 runner side + T28 supervisor): 32 tests in `runner/test/`, run with `node --test runner/test/*.test.mjs` (also part of `npm test`). Never deployed to Vercel (it is not imported by the app).
Checks at hand-over: 108 unit tests (`npx tsx --test tests/*.test.ts`), 32 runner tests, 7 browser scripts in `e2e/`, all green locally; GitHub CI green on the last push.

## Decisions by the owner (do not ask again)
Q1 YES: the phone runner may run model-proposed commands ONLY on the owner's phone, ONLY after approving that action, NEVER on Vercel (first said no on 12-21, changed to yes on 12-23; wants T26-T35 built). Q3 Cloudflare D1. Q5 EDITH. Q6 YES to `.github` and auth files when a task needs it. Q2 keep DeepSeek with its switch. The owner said to forget the Google OAuth consent screen rename: never remind them.

## The plan for T26-T35 (the owner asked for all of them; this is the order and what is left)
1. DONE T26 runner core: `runner/src/` = `server.mjs` (loopback only, auth, rate limits, 413 without destroying the socket), `jobs.mjs` (persist before ack, queue, per-workspace lock, process-group kill, output caps with UTF-8-safe cut, redaction, crash recovery, retention), `policy.mjs` (hard blocks like `gh repo delete`, `rm -rf .git`, force-push to default branch; command classes read/build-test/filesystem-mutate/git-mutate/network/other; workspace confinement by realpath), `approval.mjs` (signed, expiring, device-bound, scoped; plan mode = read-only), `callbacks.mjs` (signed outbox with backoff+jitter, 401/403 stops retries), `secrets.mjs` (env file must be 0600), `supervisor.mjs` + `start.sh` (restart with backoff, lock, process groups), `main.mjs`. The policy is a HEURISTIC, not a sandbox (documented in the file).
2. DONE T27 cloud protocol: `lib/runner/protocol.ts` (canonicalJson, signApproval, createApproval (plan mode = read-only, lifetime capped 30 s to 24 h), signBody/verifyBody, parseRunnerEvent, `RunnerClient` with error codes BRIDGE_NOT_CONFIGURED/BRIDGE_OFFLINE/UNAUTHORIZED/RUNNER_REFUSED/BAD_ANSWER). `tests/runner-protocol.test.ts` (5 tests) proves both sides sign identically (it imports `runner/src/*.mjs`, typed by the small `*.d.mts` files next to them).
3. DONE (2026-12-25) T21 task engine `lib/tasks/`, tested in `tests/tasks.test.ts`. Fixed: lost submit answer = `unknown` (not failed); result arriving before the submit answer is kept; an event that could not be saved is accepted on redelivery.
4. DONE (2026-12-25) T29 main routes `app/api/runner/` (callback, device, tasks, tasks/[id], cancel, approvals/[id]); logic in `lib/tasks/api.ts`, tests in `tests/runner-api.test.ts`; connector card "Phone runner". Left in T29: stale-heartbeat -> interrupted/unknown, retrying model interpretation, CodingSession/Workspace/Artifact entities. Never run against a real phone or real storage.
5. DONE (2026-12-26) T30 chat tools + PhoneTaskCard; T31 `/api/cli`; T32 terminal client `runner/cli/edith.mjs`; T33 `runner/bootstrap.sh`, `edith pair/cli/code`; T34 run-read-fix loop (5 failures max); T35 local end-to-end test (`tests/runner-e2e.test.ts`). Phone pairing (`lib/tasks/pairing.ts`) and self-announced quick-tunnel address replace manual Vercel variables. Cloudflare D1 Worker checked: up to date.
NOT done: nothing run on a real phone; no live test of pairing, approval card or /api/cli (needs the owner's password). Simpler than the plan: terminal UI is line based (no Tab/Ctrl+T/panels), no model-written retry of results, no CodingSession/Artifact entities, no stable tunnel address (no domain). Next: help the owner do runner/README.md "Quick setup", then fix what that shows.

## Partly done (exactly what is left)
- T19 NVIDIA: owner must add a free key; then check Health. T20 Local Brain: not tried with a real Ollama.
- T41: skills Worker not deployed (owner steps in `workers/skills/README.md`).
- T05: more splits (ChatEngine 27K, failover 24K, ConnectorsDrawer 34K, tools/github.ts 19K, MessageView 18K, health page 18K, settings env page 17K, Composer 17K). T04: light theme in chat/modals/connectors drawer, real-data Health, Agents fold. T12: `lib/mcp.ts` older URL guard.
- T09/T10: storage is live but nothing uses it yet; T10 (shared provider cooldowns) is the first user. The Worker was never called from the sandbox (workers.dev is outside its network): first live call will be the first real use. Rotate `EDITH_KV_TOKEN` if wanted (see `workers/durable-kv/README.md`).
- T40: Eve not adopted (waits for T21); Python worker service not built; Delegate not tried on a live model.
- T44: final docs pass at the end.

## Known facts and surprises (save yourself time)
- GitHub token: the owner pastes it in chat each time. Keep it in `/tmp/.ghtok` only and delete it at the end. Push with `git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $(printf 'x-access-token:%s' "$(cat /tmp/.ghtok)" | base64 -w0)" push origin HEAD:refs/heads/main`.
- Cloudflare MCP (connected by the owner, account `3c4c89c6...`): `whoami` needs the owner to approve a prompt (it timed out once; wait for "go"). The OAuth connection CANNOT create API tokens. Worker redeploy: gzip+base64 the file, decode with `DecompressionStream` in `execute`, PUT multipart to `/accounts/{id}/workers/scripts/edith-durable` with `keep_bindings: ["secret_text"]` and the `d1` binding (this keeps the secret). Account has another Worker, `dead-bot-scheduler`: not ours, do not touch. workers.dev subdomain: `baddie-angelasolos`.
- Vercel MCP: `list_deployments` (projectId `hybrid-ai-agent`, slug `dead-bot`, `target: production`) to confirm READY; `create_project_env` works (use `type: sensitive` for secrets, which cannot be read back).
- Sandbox tool traps: NEVER `pkill -f <text that is in your own command line>` (it kills your own shell, tool returns -1); stop servers with `ps aux | grep "[n]ext-server" | awk '{print $2}' | xargs -r kill` in its own call; one tool call is limited to 300 s, so build, start the server and run each browser script in separate calls (smoke needs ~100 s). dash's `kill` cannot signal a process group: do group handling in Node (`process.kill(-pid)`).
- Live Health (owner's recording 12-16): Mistral Large 4 "Not available" (free key lacks the preview model), GPT-6 Luna removed (needs a card), DeepSeek has no balance. The sandbox cannot open the live site.
- Playwright tests fake the chat stream; see RULES.md section 4. Local E2E password is any value you set with `APP_PASSWORD=...` for your own local server.
- Stale local `main` trap: `git fetch origin main && git checkout -B main origin/main` before work.

## Owner-side pending list (for the next report, only what applies)
1. NVIDIA key. 2. Try Local Brain with Ollama (optional). 3. Test install + one real chat. 4. Phone steps for the runner (when T33 bootstrap exists). 5. Optionally deploy the skills Worker. 6. Rotate the GitHub token and the `EDITH_KV_TOKEN` (both appeared in chat).

## 2026-12-26 later
Fixed: Lead agent ended tool turns with no text (maxSteps 1). Done: T10 `lib/cooldown-sync.ts`, T13 `lib/shared-throttle.ts`, T22 `/tasks` page, T11 pins + CI uses pnpm lockfile. Still open: see unticked boxes; biggest are T23-T25, T37, T44-T45, and everything that needs the owner's phone, PC or new keys.

## Testing the live app yourself (owner wants this)
`e2e/live.py` logs in and sends one message; the password is in the assistant's memory notes, never in this public repo. The assistant's own computer cannot reach vercel.app: use a Vercel sandbox desktop (the owner must approve the prompt) or ask the owner to allow the domain in network settings.
2026-12-27: stall fix (a model that only thinks is replaced after 60 s; team time limits). NOT yet checked on the live app.
