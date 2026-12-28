# EDITH UPGRADE TODO (the single list of everything left to build)

Merged from the owner's three plan files (kept word for word in `claude/plans/`):
- **D** = `claude/plans/D-draft-plan-11-tasks.md` (Draft Plan, 11 tasks)
- **U** = `claude/plans/U-upgrade-plan-v3.md` (Upgrade Plan v3, phases 0-12 + acceptance checklist)
- **C** = `claude/plans/C-cli-and-edith-code-master-plan.md` (EdithCLI + Edith Code master plan, 8 parts)

Nothing from the plans was dropped. This file turns every requirement into a checkbox. If a line here is ever shorter than the plan, the plan wins: open the plan section named in the task's `Source:` line.

## DECISION 2026-12-27 (owner): AGENTS ARE BACK, AS A TEAM
This replaces the 2026-12-26 "one assistant, no agents" decision (text about it below is history).
The Lead (Auto) has the everyday tools itself and can call `askTeam` (`lib/sdk/team.ts`): up to 4 specialists, "relay" (each reads earlier work) or "parallel". Picking one agent by hand, custom agents and the Agents page are back.
Also wanted: a continually improved, professional interface. New layer: `app/styles/polish.css`; design skills in `skills/ui-design.md` and `skills/web-interface.md`.

### U2 Agent team and redesign
- [x] Agents restored (picker, pages, custom agents); Lead keeps everyday tools
- [x] `askTeam` relay and parallel teamwork with a team card (`tests/team.test.ts`)
- [~] Not tried with real models on the live app
- [~] Redesign pass 1: home agent row, starter board, composer, bubbles, background, focus, reduced motion. Chat messages, sidebar, settings, health and history pages still need their own pass
- [x] Two design skills added from public sources (condensed)
- [x] A team request goes to the Lead, not the Coder alone (`tests/team-route.test.ts`)
- [~] Taller game preview with Full screen; agent row scrolls in one line (not tried on the phone)
- [x] Skills condensed from obra/superpowers and vercel-labs/agent-skills; a working method built into every agent (`lib/playbooks.ts`)
- [x] A model that only "thinks" is replaced after 60 s; the chat says what is running (`tests/think-limit.test.ts`)
- [ ] Verify live: team request gives a team card and a playable game (fix 8ea092f not yet tried)
- [ ] New `GITHUB_TOKEN` in Vercel (owner): the app's current one is rejected (401)
- [ ] Redesign pass 2 after the remaining features are built (owner asked)

## HOW TO USE THIS FILE (any AI assistant, any new chat)
This file lives in the `claude/` folder. Start with `claude/README.md`; the rules are in `claude/RULES.md`, the working style in `claude/AUTONOMOUS.md`, the overall state in `claude/HANDOVER.md`. Updating this file after every task is mandatory (see `claude/README.md`, "Keeping this folder alive").

1. Read ONLY the "PROGRESS BOARD" below (cheap). Do NOT read the whole file or the whole repo.
2. Take the first unchecked task. Read only that task's section: `grep -n '^## T' claude/TODO.md` then `sed -n 'A,Bp' claude/TODO.md`. Then the matching row of `claude/BLUEPRINT.md` section 2 ("Where to edit for X"). Open only the source files you need (`grep -n`, `sed -n`).
3. Work on a branch `feat/<task-id>-<slug>` from the latest `main`. Never push to `main` directly without the flow in `CLAUDE.md` (tsc, build, E2E, Vercel preview READY, fast-forward, production READY).
4. Tick boxes as parts are really done: `[x]` = built, tested, merged, production READY. `[~]` = partly done (write what is left in the same line). Never tick a box you did not verify. Things that need the owner's phone or accounts stay `[~]` until the owner confirms.
5. After each task: tick the board row, tick the sub-boxes, add ONE line to "SESSION LOG" at the bottom (date, task id, commit sha, what was NOT tested), update "Known state" in `claude/BLUEPRINT.md` (2-3 lines), commit. Then report to the owner in 3 short lines and ask "next?" (if the owner says "keep going", continue with the next task without asking until told to stop).
6. Handover to a new chat: attach the newest HANDOVER file + this `claude/TODO.md` (and the repo's `CLAUDE.md`/`claude/BLUEPRINT.md`). The board + session log tell the next chat exactly what is done and what is not.

Legend: `[ ]` not started, `[~]` partial (see note), `[x]` done and verified.

## STANDING RULES (every task must obey; merged from D, U, C and the owner)
- Free only, zero cost, no credit card. Never a paid fallback. Unknown pricing = provider disabled until verified. Never call a quota-limited free tier "unlimited". If all free routes fail: queue/pause and say why. (D rule 3, U 1.2 #9-11, U 1.3)
- Do not rebuild EDITH. Extend what exists; map existing code first and do not create duplicate systems. Keep routes, data formats, user data, env-var names, agents, visual identity. Migrations need a rollback path. (U 1.2, U part D)
- Vercel layer stays light (serverless, read-only filesystem, timeouts). Heavy work (terminal, CLI binaries, sandboxes, Python) goes to external workers/tunnels/MCP bridges. The Vercel server NEVER executes shell/code from model input. (D rule 2, C 2.x, CLAUDE.md)
- Every external provider is optional behind an adapter; a provider failure never crashes the app. Timeouts, bounded retries, circuit breakers, error classes (quota, rate limit, auth, outage, invalid request, timeout, unknown).
- Honest status always: never claim a save, push, deploy, notification, terminal connection, progress, ETA or completion that was not verified. Say what was NOT tested.
- Secrets only in env vars/secret manager. Never in code, logs, commits, prompts, chat, exports, task logs or backups. Never ask the user to paste secrets into chat (the owner pasting a token for pushing is the owner's own choice; still never write it anywhere).
- Do not weaken auth, approval gates or security. Protected files (`lib/security.ts` list: auth, security, settings, oauth, `.github`) need the owner's explicit yes.
- Idempotency keys on every side effect; never retry a consequential action without checking whether it already happened.
- Mobile-first (Android-sized screens), touch-friendly, accessible, `prefers-reduced-motion` honoured.
- Tests for critical paths; keep changes small and reviewable; one commit per task batch (owner prefers one batch commit); pnpm lockfile committed whenever `package.json` changes.
- Plain words for the owner, ONE question at a time, no jargon walls.

## DECISIONS NEEDED FROM THE OWNER (ask one at a time, only when the task reaches it)
- Q1 (before T26): CLAUDE.md says "No tool may run arbitrary code or build shell commands from model input". EdithCLI runs model-proposed commands, but only on the owner's own phone, only after approval, never on Vercel. Proposed: keep the rule for the server, add one line allowing the device-bound runner. Needs the owner's yes. FIRST ANSWERED NO on 2026-12-21, CHANGED TO YES on 2026-12-23 (phone only, each action approved, never on Vercel). The rule "no tool may run arbitrary code or build shell commands from model input" stays everywhere, including the phone. So T26-T35 (phone runner, coding sessions that run commands) cannot be built as written; they need a redesign without command execution or must be dropped. Ask the owner which later. Also: `smolagents` (runs model-written code) stays unused in T40.
- Q2 (T08): DECIDED 2026-12-16 by the owner: keep ALL model providers (DeepSeek included) in EDITH and give each provider an on/off switch (T08b). DeepSeek currently has no balance ("Insufficient Balance"), so it fails and the chain moves on; the owner can switch it off. T08 must still never ADD a paid model by automatic fallback.
- Q3 (T09): which free durable database (decide after checking current free plans: Supabase, Neon, Cloudflare D1/KV, Upstash, etc.). I recommend, the owner approves. DECIDED 2026-12-21 by the owner: Cloudflare D1 (my recommendation was Neon; the owner chose D1). Facts checked 2026-12-21 for the Workers Free plan: 500 MB per database, 5 GB per account, 10 databases, 5 million rows read and 100,000 rows written per day (queries fail after that until 00:00 UTC), Time Travel restore 7 days, at most 50 queries per Worker call. Vercel reaches D1 only through Cloudflare's web API (needs an account id, a database id and an API token, owner-side steps Q8) or a small Cloudflare Worker in front. Never call this unlimited.
- Q4 (now): U says work on branch `edith-upgrade-v3`. The existing `main` is already the permanent state, so I use one branch per task off `main` and leave `edith-upgrade-v3` alone (never delete it). Assumed yes unless the owner objects.
- Q5 (T05): rename Privacy/Terms pages from "Hybrid AI Agent" to EDITH? (must match the Google OAuth consent screen). Ask once. DECIDED 2026-12-21 by the owner: EDITH. DONE: both pages now say EDITH (the Drive folder name "Hybrid AI Agent - App Data" is left as is, so existing backups are not orphaned). The owner said to forget the Google consent screen rename; do not remind them.
- Q6 (T05, T11, T13): edits to `.github` and auth files need a yes. DECIDED 2026-12-21 by the owner: YES for `.github` and auth files when a task needs it (still say what changed in the commit message).
- Q7 (T43): D asks for glassmorphism; the owner approved the "aperture" redesign (graphite + signal amber). Proposed: add glass layers, light-catcher borders, bento layout on top of aperture instead of replacing it.
- Q8 (T20, T28, T41): owner-side steps I cannot do: Cloudflare account/domain/tunnel, Cloudflare Worker + KV, Ollama on a PC, Termux/Ubuntu setup on the phone. I give exact steps, never ask for secrets in chat.
- Q9 (note): earlier the owner said "do not port old v3 features from `archive/main-before-restore`". These plans now ask for the same features. The plans are the latest instruction: build them fresh on current `main`. The archive branch may be read for ideas only. Never copy `lib/tools/code.ts` / `typescript.ts` (arbitrary code from model input).

## STATUS FOR THE NEXT CHAT (updated 2026-12-23; read this first)
DONE and live (`main`): T01, T06, T07, T08, T08b, T12, T14-T17, T36, T38, T39, T40, T41 (Worker not deployed), T42, T43, T09 (D1 + Worker live, nothing uses it yet), T04 and T05 partly. BUILT but not on a phone: T26/T27(runner side)/T28(supervisor) in `runner/`. BUILT, waiting for the owner: T19 (NVIDIA key), T20 (Ollama + tunnel). Tests: `npm test` = 103 unit + 32 runner tests; `e2e/*.py` 7 browser scripts; all green locally.
2026-12-25: T21 tested and fixed, T29 main routes built (not tried with a phone). 2026-12-26: T30-T35 code written and tested locally. Next: the owner's phone setup (runner/README.md), then fixes.
Needs the OWNER (2026-12-26):
- Phone setup: runner/README.md "Quick setup". Then report what the app shows.
- Optional: live check of whiteboard/memory in chat; NVIDIA key (T19); DeepSeek balance.
CONTINUE HERE: see the START HERE block at the top of HANDOVER.md.

Lessons for any assistant: after every merge run `git checkout -B <branch> origin/main` (a stale local `main` caused 3 rebases); push to a NEW branch name instead of force-pushing; the Playwright E2E scripts fake the chat stream with `route.fulfill` (see `e2e/memory-save.py`), so no real model key is needed.

## PROGRESS BOARD (tick here AND in the task section)

### Wave 0 - carry-over from handover v20 (small, first)
- [~] T01 Live Health check: fix red models (mistral-large-4-0, gpt-6-luna, deepseek-v4.1-flash-1017, GLM-5.3) + confirm Drive banner gone
- [ ] T02 PWA install check on the live app
- [ ] T03 Verify whiteboard notes are used in real chats
- [ ] T04 Polish pass for pages not yet checked + light theme + phone checks
- [ ] T05 Housekeeping (file splits, CI typecheck, Privacy/Terms question, unused env field)

### Wave 1 - foundations (U phase 0-1, D rules)
- [x] T06 Baseline, rollback point, re-verify known issues, repair/trace the orchestrator tool loop
- [x] T07 Memory persistence returns success only after a verified write (P0)
- [x] T08 One shared provider policy for routing and Health (Kilo) + free-only allowlist, no paid fallback
- [x] T08b On/off switch for every model provider (owner request 2026-12-16)
- [ ] T09 Durable storage adapter + free database decision
- [~] T10 Durable provider quota/cooldown state (P0)
- [~] T11 Pin dependencies, deterministic CI, lint, type-check, tests
- [x] T12 Shared safe-fetch / SSRF protection
- [x] T13 Shared auth rate limiting

### Wave 2 - Connectors Mode (D1-D4)
- [x] T14 `@` trigger menu + automatic connector discovery (D1)
- [x] T15 Zapier registered as a built-in connector (D3)
- [x] T16 Zapier Mode and Built-In Connectors Mode toggles (D2)
- [x] T17 Per-connection on/off switch + Always/Ask/Blocked (D4)

### Wave 3 - models and local brain (D9-D11)
- [ ] T18 New provider connections: verify free models (Mistral, Supernova/SambaNova, Experimental Lab, DeepSeek) (D11)
- [~] T19 NVIDIA skills, blueprints, NIM free models (D10)
- [~] T20 Local Brain mode + local models in chains (D9)

### Wave 4 - durable tasks and app screens (U phase 2-4, 10, 11)
- [~] T21 Durable task engine
- [~] T22 Taskbar in the sidebar
- [ ] T23 Coding Sessions in the sidebar
- [ ] T24 Notifications
- [ ] T25 Storage, backup, restore, export

### Wave 5 - EdithCLI + Edith Code (C) and the coding agent (D5)
- [~] T26 Local runner service + durable local job manager (C 2.5-2.7). Built + 32 tests; owner phone test pending.
- [~] T27 Credentials, device pairing, approval model (C 2.3, 2.4, 2.8). Runner side done; cloud side next.
- [~] T28 Cloudflare Tunnel + supervisor + `start.sh` (C 2.9, 2.10). Supervisor done; tunnel is an owner step.
- [~] T29 Vercel job API, callbacks, heartbeats, events (C 2.5)
- [~] T30 App flow: decide cloud vs phone, approval, connect, return result to the original chat (C 0, 2.2, 2.6, 6)
- [~] T31 `/api/cli` backend with server-enforced Plan/Build (C 3.1, 3.4)
- [~] T32 Edith Code terminal app (TUI) (C 3.2-3.5)
- [~] T33 Dispatcher, aliases, paths, bootstrap (C 3.6)
- [~] T34 Coding agent: run, read errors, fix, retry loop (D5)
- [~] T35 End-to-end verification of EdithCLI/Edith Code (C 7.3 phase 7)

### Wave 6 - capabilities (U phase 5-9)
- [x] T36 Research: separate search and page-reader adapters
- [ ] T37 Browser Agent
- [x] T38 Voice and image fallbacks
- [x] T39 Memory system categories, retrieval, controls

### Wave 7 - architecture, skills, RAG, UI, docs (D6-D8)
- [~] T40 Hybrid SDK architecture (11 SDKs)
- [~] T41 `skills/` folder + Cloudflare Worker edge filtering + free CLIs (D7)
- [x] T42 Zero-cost RAG system (D8)
- [x] T43 Full UI upgrade: glassmorphism, bento, spring motion, contrast controls (D8)
- [~] T44 Docs and README (kept up to date after every task; final pass at the end) for everything
- [ ] T45 Final release gate (U part 7 checklist + C acceptance)

---
## WAVE 0 - carry-over from handover v20

## T01 Live Health check and red models
Source: HANDOVER v20 section 3 items 1-2.
- [ ] Ask the owner for (a) a screenshot or recording of `/health` on the live app after the v20 deploy. (Token and app password are given by the owner in chat when needed; never stored.)
- [~] `mistral-large-4-0` id is VALID (Mistral docs list `mistral-large-4`, `mistral-large-4-0`, `mistral-large-latest`; status Public Preview, 1M context). Owner's recording confirms "Not in Mistral's current model list for your key": the key does not have this preview model, so it is skipped automatically (no fix needed). The cause is the free plan/key, not the id: needs the owner's /health screenshot. Retired ids removed (see Session Log). Not changed: ctx 256000 in `lib/models.ts` (docs say 1M; free input limit unverified).
- [x] Owner's recording (2026-12-16): Health = 29 ready, 0 out of quota, 3 not available. `gpt-6-luna` test returned "Verify with a payment method (temporary $1 hold)" = needs a card, breaks the no-card rule: REMOVED from models and chains. `deepseek-v4.1-flash-1017` (Experiential Labs) listed Ready but NOT tested; the same account-verification message may hit it too: owner presses its Test button and tells the result.
- [ ] Does SambaNova GLM-5.3 answer fast with `reasoning_effort: low` (`lib/failover.ts` fetch wrapper)?
- [~] DeepSeek: the owner's test showed "DeepSeek V4 Pro: Insufficient Balance" (no credit). Health still lists it Ready. Stays last in chains until Q2 is decided; recommendation: remove it.
- [x] Kilo `baidu/ernie-5.5-flash-preview:free` and `liquid/lfm-3-1.7b:free` were "Not available" in the live list: removed.
- [ ] Confirm the "Local backup mode" banner is gone (Google Drive published).
Done when: every model the owner uses shows Ready or a true reason.

## T02 PWA install check
Source: HANDOVER v20 item 3.
- [ ] Owner tests install from https://hybrid-ai-agent.vercel.app in Chrome (Menu > Install app).
- [ ] If "cannot be installed": check manifest (icons 192/512 any + maskable, `id`, `start_url`, SW fetch handler), test in headless Chrome with Playwright, Lighthouse-style installability.
Done when: the owner confirms the app installs.

## T03 Whiteboard notes really used
Source: HANDOVER v20 item 5.
- [ ] Owner writes a note ("answer in short Bangla") and chats; confirm the reply follows it. Incognito must skip notes.

## T04 Polish pass (owner wants every page and tab upgraded)
Source: HANDOVER v20 item 4.
- [ ] Connectors drawer (`components/ConnectorsDrawer.tsx`).
- [ ] Settings sub-pages: `env`, `commands`, `custom-agents`, `self-modifier`, `voice`, `profile`, `app`.
- [ ] MessageView (assistant/user messages, tool cards, code blocks), Composer menus, approval modal, sheets, StudyCards.
- [~] Light theme after the redesign (switch in Settings > Appearance). Checked 2026-12-21 at 390 px: home, agents, health, history, knowledge, whiteboard, settings, appearance, env, voice, profile, app. Still to check in light: chat messages with tool cards, code blocks, approval modal, sheets, connectors drawer.
- [~] Health with real data on a phone (ModelCard layout); Agents page chain length (fold). Done: provider rows now wrap the hint to 2 lines, so env names like MISTRAL_API_KEY are fully visible. Not done: a check with real model data and the Agents chain fold.
- [ ] Animation performance on a real phone (blur on headers, many animations).
Do not overlap with T43; T43 adds the new glass look on top.
- RESULT 2026-12-21 (partial): fixed on `main`: Settings > App and data showed two different versions ("EDITH 19" and chip "v18"), now both say 20 (the v20 baseline named in HANDOVER; there is no single version source in the code, so it is still a hand-edited string); Whiteboard said "Saved not yet", now "Nothing saved yet"; Knowledge: the web address placeholder is shorter and the "Add page" button no longer wraps; Settings list hints wrap to 2 lines instead of being cut. No horizontal overflow found on 12 pages at 390 px. Unit 89 and all 7 browser scripts green. Open: the unticked items above (needs real phone and real data).

## T05 Housekeeping
Source: HANDOVER v20 items 6-7.
- [x] Privacy and Terms pages: renamed to EDITH (Q5 answered EDITH, 2026-12-21).
- [ ] `CLAUDE.md` mention of `claude/TODO.md` is valid again (this file). Keep it.
- [~] Split files over ~15 KB. DONE 2026-12-21: AppProviders 43K -> AppProviders 10K + ChatEngine 27K + appContext 5K + LoginScreen 2K; failover 33K -> failover 24K + failover-errors 6K + failover-ledger 4K (old import paths still work through re-exports). Left: ChatEngine 27K, failover 24K, ConnectorsDrawer 34K, tools/github.ts 19K, MessageView 18K, health page 18K, settings env page 17K, Composer 17K, settings [section] 16K, storage.ts 15K.
- [x] CI `tsc --noEmit` (`.github` protected: owner's yes, Q6). Done 2026-12-21: `ci.yml` now runs `npm run typecheck` and `npm test` before the build. Note: `tsx` is not in package.json, so `npm test` fetches it with `npx` unpinned; pin it as a devDependency later (updates the lockfile). Note: `typecheck` script already exists in `package.json`.
- [x] Removed the unused `EXPERIMENTAL_LAB_MODEL` field from the Connectors form (the env name stays allowed).

---
## WAVE 1 - foundations

## T06 Baseline, rollback, re-verify, orchestrator repair  (DONE 2026-12-16)
Source: U Phase 0, U part A, C 4.1-4.2, C 5.10.
- [x] Baseline: v20 state `606c7a0` (tag `pre-upgrade-v20`, roll back with `git revert`/redeploy that tag; no data format changed by any task so far). Env-var names unchanged.
- [x] Type-check, build, E2E (`e2e/smoke.py` 42/42, `e2e/provider-switch.py` 6/6) all green at `7425043`. No existing failures.
- [x] Re-verified known issues on `7425043` (result: STILL REAL unless noted):
  - Memory persistence: REAL. `lib/tools/core.ts` `saveMemoryFact.execute` returns `saved:true` before anything is stored; the client saves afterwards (`components/AppProviders.tsx` ~line 410). -> T07.
  - Task engine: REAL, none exists. -> T21.
  - Quota/cooldown state: REAL, in-memory `Map` (`lib/failover.ts` `ledger`). -> T10.
  - Kilo health vs routing: looks FIXED (live Health shows Kilo ready without a key), but no regression test. -> T08 adds one.
  - Dependencies: no `latest` ranges; `^` ranges + pnpm lockfile; engines node >=22. CI still runs `npm install` (not the lockfile), no lint/test step. -> T11.
  - SSRF: PARTLY there: `lib/security.ts` `isPrivateIp`, `assertSafeWebhookUrl` used by webhook + MCP. Not verified: redirect re-checks, DNS rebinding, Jina reader path. -> T12.
  - Auth throttle: REAL: in-memory `Map`, trusts `x-forwarded-for` (`lib/auth.ts`). -> T13.
  - Research: REAL: Tavily only + Jina reader (`lib/tools/web.ts`). -> T36.
  - Taskbar, Coding Sessions, Browser Agent, notifications: REAL, not in `PAGES` (`components/AppShell.tsx`). -> T22, T23, T37, T24.
- [x] Already satisfied (do not duplicate): connector permissions `lib/connectors/permissions.ts`; slash commands `lib/skills.ts`; MCP `lib/mcp.ts`; whiteboard/memory `lib/board.ts`; provider switches (T08b); approval flow `toolApproval` in `lib/tools/index.ts`.
- [x] Orchestrator tool loop PROVEN by `tests/tool-loop.test.ts` (3 tests, run `pnpm test`): tool executes, result is sent back to the model, final answer returned; `maxSteps` stops a runaway loop; a throwing tool does not crash the run. Loop = `ToolLoopAgent` + `isStepCount` in `lib/orchestrator.ts`; no second orchestrator needed.
- [x] Change plan (files each big task will touch; read claude/BLUEPRINT.md for the rest):
  - T21 task engine: new `lib/tasks/` (types, state machine, store adapter), `app/api/tasks/*`, hooks into `app/api/chat/route.ts`.
  - T22/T23: `components/AppShell.tsx` PAGES, new `app/(app)/tasks`, `app/(app)/coding`.
  - T26-T33: new top-level `runner/` (phone side) + `app/api/cli/*`, `app/api/devices/*`; reuse `lib/tasks`.
  - T40: new `lib/agents-sdk/` bridge modules; keep `lib/orchestrator.ts` as the entry.
  - T41: new `skills/` folder + `workers/skills/` (Cloudflare Worker) + `lib/skillstore.ts`.
Done when: baseline and rollback are written down and the tool loop is proven by tests. (met)

## T07 Memory persistence (P0)  (DONE 2026-12-16)
Source: U 2.1 "P0 Memory persistence", U Phase 6 (first part). Files: `lib/tools/core.ts`, `lib/memory.ts`, `components/AppProviders.tsx`.
- [x] `saveMemoryFact` no longer has a server `execute`. The browser runs it (`onToolCall` in `makeChat`): save -> read back -> only then `addToolOutput` with the real result (`saved`, `storedOn: drive|device`, `syncPending`, or an `error`). The chat continues by itself (`memoryToolStepDone`).
- [x] Secret check kept on the server in the tool input schema (`redactSecrets` refine).
- [x] Success only after write AND read-back (`saveFactVerified`, `lib/memory.ts`); failed write / failed read-back / storage error = `saved:false` with a reason; retry with same id or same text never duplicates.
- [x] Tests: `tests/memory-verified.test.ts` (7), `tests/tool-loop.test.ts` (4), `e2e/memory-save.py` (faked chat stream: browser saves, 2nd request carries the real result, fact shows on Whiteboard > Facts).
- [x] Whiteboard = memory kept working (E2E smoke 42/42).
- [ ] Not tested with a real model on the live site (needs one real chat: "remember that I like short answers"). When Drive is connected, `storedOn` should say `drive`.

## T08 One provider policy for routing and Health + free-only allowlist  (DONE except the queue/pause item, 2026-12-16)
Source: U 2.1 "P1 Kilo", U Phase 5, U part 5, D rule 3. Files: `lib/failover.ts`, `lib/models.ts`, `lib/catalog.ts`, `lib/agents.ts`, `lib/useHealth.ts`, `app/api/health/models/route.ts`, `app/(app)/health/page.tsx`.
- [x] Routing and Health agree on who is usable (Kilo = usable without key; others need a key; switched-off providers skipped). Regression tests in `tests/provider-policy.test.ts`.
- [x] Pricing note required on every model (`ModelDef.free`); test fails if one is missing; only DeepSeek is "pay-as-you-go" (owner kept it, Q2). No billing/upgrade code anywhere. No fallback ever ADDS a paid model.
- [x] Error classes: quota, rate limit (quota/minute), auth, model gone, overloaded, timeout, network, NEW `billing` (402 / "insufficient balance" / "add a card": benched 6 h, Health shows "Needs credit"), NEW `invalid` (400/422: not benched, not treated as temporary), other.
- [x] Timeouts + cooldown ledger act as circuit breaker; capability metadata (vision/docs/tools/ctx) routes by need.
- [x] Health: a failed Test now turns the row red at once and stays red (kept on the page, because the next refresh can be answered by another server instance; durable fix = T10).
- [ ] If no eligible provider: queue/pause the task and tell the user why. Needs the task engine (T21); today the chat shows the FailoverError list.
- [x] DeepSeek policy decided (Q2): keep, with switch (T08b).

## T08b On/off switch for every model provider
Source: owner request 2026-12-16 (not in the plans). DONE in `feat/t08b-provider-switches`.
- [x] `Settings.disabledProviders` (`lib/settings.ts`, sanitized to known provider ids, saved with the other settings).
- [x] Switch on every provider row of `/health` (Gemini, Groq, Mistral, SambaNova, DeepSeek, Kilo, OpenRouter, Experiential Labs); off = grey dot, "Switched off", counts and "who answers right now" ignore it.
- [x] Chat request sends `disabledProviders`; `/api/chat` validates it; `getChain({ disabled })` skips those models with reason "provider switched off" (also for custom agents). Tested: 13 -> 5 nodes with groq+gemini off.
- [x] E2E `e2e/provider-switch.py` (8 switches, off survives reload, chat request carries it).
- [ ] NOT covered yet: `/api/transcribe` (audio) and the Health "Test" POST do not read the switch (server has no settings store); image generators/helper models have no switch. Add if the owner wants.

## T09 Durable storage adapter + free database decision
Source: U Phase 2 "Free-tier deployment behavior", U Phase 11, U part 5.
- [x] Check CURRENT free plans (limits, region, config) of candidate stores; recommend one; owner decides (Q3). Done 2026-12-21: Neon, Supabase and D1 compared; the owner chose Cloudflare D1 (limits in the Q3 line above). Never call a free tier unlimited.
- [x] Storage adapter interface (replaceable); keep existing IndexedDB/device storage and Google Drive backup as fallback; clear limits. Done 2026-12-21: `lib/durable/store.ts` (`DurableStore`, `MemoryStore`, `D1Store`, `getDurableStore`); nothing uses it yet, so device storage and Drive are untouched.
- [~] If the durable store is down: degrade safely and say so. The store returns plain results and never throws, and `getDurableStore` is null when not set up; the part that tells the user in the app comes with T10.
- [x] Owner-side setup steps written without secret values; new env-var names documented. DONE 2026-12-21 by the assistant with the owner's go: D1 database `edith-durable` created, the Worker `edith-durable` deployed (see `workers/durable-kv/README.md`), `EDITH_KV_URL` (plain) and `EDITH_KV_TOKEN` (sensitive) set in Vercel (production + preview; the URL also in development). The Cloudflare connection cannot create API tokens (no OAuth scope), so a Worker with a database binding is used instead of a D1 API token; `CLOUDFLARE_D1_*` stay supported but unused.

## T10 Durable provider quota/cooldown state (P0)
Source: U 2.1 "P0 quota state". Files: `lib/failover.ts` (in-memory `Map`).
- [x] Persist cooldown/quota state in the durable adapter (T09); in-memory cache only as an optimization.
- [x] Multiple instances do not keep choosing a provider known to be unavailable.
- [x] If durable storage is down: degrade safely, do not claim global sync.
- [x] Tests.

## T11 Dependencies, CI, tests
Source: U 2.1 "P1 deps and CI", U Phase 12, C 5.10. (pnpm lockfile already exists.)
- [x] No `latest` ranges: pin compatible versions (check `package.json`); do not upgrade unrelated deps.
- [x] Pin/document the Node version verified against Next.js and AI SDK.
- [~] CI: deterministic install (the workflow still runs `npm install`; switch to the pnpm lockfile, owner's yes for `.github`, Q6), lint, type-check (`pnpm typecheck`), unit tests, build. | 12-26: lint not added
- [~] Add `lint` and `test` scripts. Bring the owner's earlier test suites (phase3, mcp, custom, selfmod, tools_github, router, voice; run with `npx tsx`) into the repo if the owner provides them. | 12-26: no lint script, old suites not brought in

## T12 Shared safe-fetch / SSRF  (DONE 2026-12-16)
Source: U 2.1 "P1 SSRF", C 2.7. New file `lib/safe-fetch.ts` (`lib/security.ts` untouched: protected).
- [x] One central `assertPublicUrl` + `safeFetch`: https only (http optional), no credentials in URL, blocks localhost/.local/.internal/metadata names, private/link-local/loopback/CGNAT/reserved literals (IPv4 + IPv6 incl. `::ffff:`).
- [x] Address re-checked at CONNECTION time (`guardedLookup` on the socket) = defeats DNS rebinding; redirects followed by hand (max 3), every hop re-checked, https->http refused.
- [x] Total timeout, response size limit (truncates), content-type allow list.
- [x] Used by: webhook tool (no redirects, 200 KB cap) and the page reader (`readWebPage`: URL checked before it is sent to Jina; Jina reply capped at 400 KB). Previously the reader only checked the protocol.
- [ ] Still on the old guard (`assertSafeWebhookUrl` + `redirect:'error'`, no connection-time check): `lib/mcp.ts` (streaming MCP calls). Move it over when T40 touches MCP.
- [ ] Browser Agent (T37) and research reader (T36) must call `safeFetch`.
- [x] Tests: `tests/safe-fetch.test.ts` (7: unsafe URLs, redirects, rebinding, local server never hit, real public call, size limit, content type).

## T13 Shared auth rate limiting
Source: U 2.1 "P1 Auth throttling". File: `lib/auth.ts` (protected, owner's yes).
- [x] Shared rate-limit store when available (T09); conservative in-memory fallback.
- [x] Trust forwarded-IP headers only from the platform's trusted proxy; arbitrary client headers cannot bypass.
- [x] Tests incl. missing shared storage.

---
## WAVE 2 - Connectors Mode (D1-D4). Registry file is `lib/connectors/registry.ts` (the plan says `lib/connect/registry.ts`; same thing). UI: `components/ConnectorsDrawer.tsx`; permissions: `lib/connectors/permissions.ts`; composer: `components/Composer.tsx`; tools: `lib/tools/index.ts`, `lib/orchestrator.ts`.

## T14 `@` trigger + auto-discovery  (DONE 2026-12-16)
Source: D task 1. Files: `components/Composer.tsx` (picker), `lib/connectors/modes.ts` (`extractMentions`, `connectorAllowed`), `lib/tools/index.ts`, `lib/orchestrator.ts`, `app/api/chat/route.ts`.
How: `@` at a word start opens a menu of connections that are connected, switched on, allowed by both modes and not blocked. The chat request carries `mentions`; the server brings that connection's tools in even for an agent that would not hold them (never past a mode, a switch or a block) and tells the model "the user tagged X, use it" (or "X is not available"). Without `@`, the prompt lists the enabled connections EDITH may use on its own.
- [x] Typing `@` in the chat box opens a selectable menu of built-in AND external connectors/integrations (mobile-friendly).
- [x] A connector picked with `@` passes explicit connector context so EDITH knows which one to invoke.
- [x] EDITH can also choose and use enabled connectors on its own when no `@` is typed.
- [x] Respects Mode toggles (T16) and per-connection switch/permissions (T17).
- [x] E2E test for the `@` menu.

## T15 Zapier as a built-in connector  (DONE 2026-12-16)
Source: D task 3. Registry id `zapier`, env `ZAPIER_WEBHOOK_URL` (Zapier "Catch Hook" URL), tool `callWebhookConnector`, default permission ask. Note: the plan says `lib/connect/registry.ts`; the real file is `lib/connectors/registry.ts`.
- [x] Zapier registered in `lib/connectors/registry.ts` as a first-class discoverable entry: standard metadata, auth/webhook configuration, tool schemas (Zapier exists today only as a placeholder example in the custom-connector form).
- [x] Zapier calls go through the shared safe-fetch (T12), secrets stay server-side.
- [x] Tests.

## T16 Zapier Mode and Built-In Connectors Mode  (DONE 2026-12-16)
Source: D task 2. Built-In Mode covers GitHub, Vercel, Web, Make, n8n, custom webhooks and MCP servers; Zapier Mode covers Zapier only. Enforced on the server (`connectorAllowed`, the webhook tool itself refuses switched-off ids). UI: top of the Connectors drawer.
- [x] Two independent on/off toggles inside Connectors UI/Settings.
- [x] Both on: both sets usable. One on: only that set usable, the other strictly blocked (server-enforced, not only the prompt). Both off: no connections at all.
- [x] Tests for all four combinations.

## T17 Per-connection switch + permissions  (DONE 2026-12-16)
Source: D task 4. Switch beside every connected built-in, custom webhook and MCP server (list `settings.connectors.off`; keys stay saved). Permissions Always/Ask/Blocked already existed (`lib/connectors/permissions.ts`) and still win over everything.
- [x] On/off switch for every saved connection without deleting its credentials/config.
- [x] Permission mode per connection: `Always`, `Ask`, `Blocked` (extend the existing `lib/connectors/permissions.ts`; the client may only make it stricter than the server default).
- [x] Tests.

---
## WAVE 3 - models and local brain

## T18 New provider connections: verify free models
Source: D task 11 and D rule 4, U Phase 5. Status: providers are wired (Mistral, SambaNova = "Supernova Cloud" in the plan, Experiential Labs = "Experimental Lab", DeepSeek) from handover v20; the verification/completeness part is open.
- [ ] Mistral docs (checked 2026-12-15): `mistral-medium-latest` (Medium 3.5) is deprecated 2026-10-31, retires 2027-04-30 (alternative Large 4); `mistral-small-latest` = Small 4 OK; Mistral also hosts GLM 5.3/5.4 and DeepSeek V4.1 Flash 1017 on its own API (ids `zai-glm-5-3`, `zai-glm-5-4`, `deepseek-v4-1-flash-1017`): check if free on the Experiment plan. `ministral-14b-latest` exists too.
- [ ] Check each provider's official docs/endpoints online for which models are really free with the owner's key (use free-tier aggregators only if needed to stay zero-cost).
- [ ] Add ALL verified free models to the chain/list via env vars; remove dead ids (`lib/catalog.ts` prunes).
- [ ] Re-check pricing before enabling; unknown = disabled (T08 policy).
- [ ] Document env-var names in README (T44).

## T19 NVIDIA skills, blueprints, models  (models BUILT 2026-12-16; skills/blueprints/CLI still open)
Source: D task 10.
- [x] Researched (third-party package docs, 2026-12-16; nvidia.com / build.nvidia.com pages themselves NOT retrieved): free NVIDIA API Catalog key from build.nvidia.com, no card, about 40 requests/min per model, OpenAI-compatible at `https://integrate.api.nvidia.com/v1` (+ `/models` for the live list). Some video models are enterprise-gated.
- [x] Provider `nvidia` added (env `NVIDIA_API_KEY`, optional, connector field in "AI Models"): Nemotron Super 49B, Nemotron Ultra 253B, Llama 3.3 70B, Llama 4 Maverick (vision). They sit just before the community gateways in every agent chain (`place()` in `lib/agents.ts`). Live catalog check (`lib/catalog.ts`) prunes ids the key cannot use, so a wrong guess shows "Not available" instead of failing chats. Health shows an NVIDIA row with its own switch.
- [ ] Owner: create a free key at build.nvidia.com, add it in Connectors > AI Models > NVIDIA key. Then check Health: which of the 4 models show Ready (fix ids to the live list). Not tested with a real key.
- [ ] Official NVIDIA pages still to inspect: free-tier skills, RAG/agent blueprints (feed T42), NVIDIA CLI (feeds T41). Reject anything that needs a card or paid plan and write it here.

## T20 Local Brain  (BUILT 2026-12-16; waits for the owner's real computer test)
Source: D task 9. (U excludes local WebGPU/WASM inference; this is Ollama on the user's own hardware through a tunnel.)
- [x] Provider `local` (`lib/models.ts` `localModelDef`, `lib/failover.ts` `createLocalNode`): OpenAI-compatible endpoint from env `LOCAL_BRAIN_URL` (public https tunnel address ending `/v1`; checked with `assertPublicUrl`, never taken from chat input) + optional `LOCAL_BRAIN_KEY`. Connector card "Local Brain" in Connectors sets both env vars.
- [x] Settings `localBrain: { enabled, models[] }` (`lib/localbrain.ts`), sent with every chat request, cleaned on the server.
- [x] OFF (default): the local endpoint is never contacted and never even looked at. ON: the local models are asked FIRST for every agent (also custom agents, also with rotation); cloud models follow.
- [x] Offline: 8 s connect limit, failure benches the local model for 20 s (network) / 120 s (timeout) so messages do not wait for it, cloud answers automatically. (Fixed on the way: `markFailure` ignored `local:` keys.)
- [x] UI: Local Brain card at the top of `/health` (switch, live status, models found on the computer as one-tap chips, add/remove by name, max 5) + `GET /api/health/local` (one tiny `/models` call through safe-fetch; never returns the address or key).
- [x] Tests: `tests/local-brain.test.ts` (5), `e2e/local-brain.py` (11, local endpoint and chat reply faked).
- [ ] Not tested against a real Ollama. Owner steps (Q8, no secrets in chat): 1) install Ollama on the PC, `ollama pull llama3.2:3b`; 2) run `cloudflared tunnel --url http://localhost:11434 --http-host-header="localhost:11434"` (free, no account; the address changes each run; a fixed address needs the named tunnel from T28); 3) EDITH > Connectors > Local Brain > address `https://<that-address>/v1`; 4) Health > Local Brain ON > tap the model chip. Not supported: Local Brain models inside a custom agent's own explicit list (they are asked first anyway when ON).

## WAVE 4 - durable tasks and app screens

## T21 Durable task engine
Source: U 2.1 "P0 task engine", U Phase 2, C 2.5 (durable task record), C 7.1. Needs T09. Current chat route has `maxDuration = 300`, so tasks must not live in one request.
- [~] States: `queued`, `planning`, `running`, `waiting_approval`, `paused`, `retrying`, `completed`, `failed`, `cancelled` (plus C states: `awaiting_approval`, `waiting_for_terminal`, `connecting`, `accepted`, `waiting_for_user`, `cancelling`, `interrupted`, `unknown`). One well-defined state machine. | 12-26: approval states only, no planning/paused/retrying
- [~] Task record: id, owner id, type, title, original request, plan/phase, status, progress (only if real), current step text, created/updated/started/completed times, last heartbeat, lease owner + expiry, retry count + next retry, checkpoint data, approval requirements + history, result summary + output refs, error category + safe message, idempotency key. C fields too: `conversationId`, `originatingMessageId`, `deviceId`, `surface` (`edith_app` | `edith_code`), `workspaceId`, `approvalId`, `estimatedDurationSeconds`, `actualDurationSeconds`, `currentPhase`, `lastProgressMessage`, `resultArtifactIds`, `finalAssistantMessageId`. | 12-26: command tasks only
- [x] Append-only `TaskEvent` timeline (not only latest status).
- [~] Separate task creation from task execution; leases + heartbeats to recover abandoned tasks; checkpoints after meaningful steps. | 12-26: no leases or checkpoints
- [ ] Retry only transient failures (exponential backoff + jitter), max retry policy, dead-letter/failed state; pause, resume, cancel, manual retry.
- [x] Idempotency; never retry a consequential action without checking it already happened.
- [~] Structured, secret-redacted logs; per-user concurrency/resource limits; replaceable queue/db adapter. | 12-26: redaction only, no per-user limits
- [ ] Foreground worker or manual "Resume pending tasks" when scheduled background execution is unavailable (needs owner's yes for Upstash/Vercel cron if used). Do not promise background execution the host cannot guarantee.
- [~] Tests: create, persist, interrupt, recover, resume, complete without duplicate side effects. | 12-26: no interrupt/resume test

## T22 Taskbar (left sidebar)
Source: U Phase 3, U 2.1 "P2 Task Center", U part 6, C 6. File: `components/AppShell.tsx` (`PAGES`, `NavPanel`).
- [~] Sidebar entry "Taskbar" with active-task count/unread badge; works in the mobile drawer. | 12-26: sidebar entry, no badge
- [~] Shows active, queued, waiting-for-approval, paused, retrying, recently completed, failed tasks. | 12-26: phone tasks only, last 20
- [~] Each row: title, status, progress only when measurable (never invented), current phase/step, last update, agent/provider when useful, short error/waiting reason. C extras: originating conversation, device/runner state, elapsed time, optional ETA range. | 12-26: no progress or provider
- [~] Actions: open details, pause, resume, cancel, retry, approve/reject, view logs/checkpoints, copy result, open chat, dismiss/archive without deleting the audit record. | 12-26: approve, deny, cancel only
- [x] Updates from persisted events/polling, not only React state. Useful empty, loading, offline, error states. No hover-only interaction.

## T23 Coding Sessions (left sidebar)
Source: U Phase 4, U 2.1 "P2 Coding Sessions", U part 6, C 6.
- [ ] Sidebar entry "Coding Sessions" with active/recent count.
- [ ] Create a session with goal + optional repo context; link repo, branch, commit, workspace reference.
- [ ] Persist request, plan, decisions, files inspected/changed, commands, test results, logs, checkpoints, status, timeline; resume after refresh/sleep/interruption; keep sessions separate; search/filter by repo/status/date/title.
- [ ] Export patch/diff and session report.
- [ ] Show proposed vs edited vs committed vs pushed vs deployed.
- [ ] C links: task IDs, Plan/Build mode, model/fallback tier, pending diffs, terminal device, timestamps.
- [ ] Safe workflow: inspect repo/branch, record baseline, feature branch, plan + affected files, small changes, tests after each unit, review diffs for secrets, approval before protected-branch ops / merge / production deploy / secret changes / destructive operations, verify commit/push/deploy from real tool output, save summary + recovery checkpoint. Detect branch drift/conflicts; keep an exportable patch if GitHub is unavailable; never put secrets in logs; never claim deploy from a push alone.

## T24 Notifications
Source: U Phase 10, U 2.1 "P2 notifications".
- [ ] Event types: task completed, failed, needs approval, paused (provider quota), coding checkpoint ready, deployment verification done.
- [ ] In-app notification center (required baseline) + unread indicator on the Taskbar; state survives refresh.
- [ ] Optional Web Push only when supported and configured; device notification only after permission; if unavailable in-app still works.
- [ ] Preferences (+ quiet hours if supported) and a permission explanation; idempotency keys against duplicates; link back to the task/session.
- [ ] Never claim delivery unless confirmed. SW currently only caches the shell (`edith-v20`).

## T25 Storage, backup, restore, export
Source: U Phase 11. Needs T09.
- [~] Keep Google Drive + IndexedDB paths; storage adapter in use for tasks/sessions. | 12-27: kept; tasks use durable storage; no coding sessions yet
- [~] Versioned exports/backups of important EDITH data; restore with conflict detection; never overwrite newer data with an older backup silently. | 12-27: restore from export added, never overwrites; export has no version number; settings not included
- [~] Encrypt sensitive data where supported; NEVER include provider secrets in exports. | 12-27: exports hold no provider secrets; export file itself is not encrypted
- [ ] Explain in the UI what is local-only, cloud-persisted, backed up.

---
## WAVE 5 - EdithCLI (Part 1) + Edith Code (Part 2) + coding agent. Read C sections 2-7 before starting T26. Sample code in C may be rewritten (C part 8 says so) but the goals stay.

## T26 Local runner + durable job manager (phone, Termux/PRoot Ubuntu)
- RESULT 2026-12-23: `runner/` built (see `runner/README.md` and HANDOVER.md for the file map and the exact next steps). Tests: `node --test runner/test/*.test.mjs` (32: policy, approvals, job lifecycle, process-tree kill, timeout, crash recovery, duplicate submit, symlink escape, oversized body, outbox retry, secrets, supervisor). Not tested: a real Termux phone, a real tunnel, a real approval coming from the cloud side.
Source: C 2.5, 2.7, 5.1-5.9. Q1 must be answered first. New folder (suggest `runner/`) in the repo, runs on the phone, NOT on Vercel.
- [x] Node HTTP runner on `127.0.0.1:8787` only (never 0.0.0.0); `/health`, `/version` with minimal info; `/run` only for short bounded commands; `/jobs` async for long work.
- [x] Auth on every non-public endpoint, `crypto.timingSafeEqual` after equal-length check; validate method, path, content type, schema, body size, request id; proper 400/401/403/404/409/413/429/5xx; count bytes; 413 without `req.destroy()` as the normal path.
- [x] Accept job -> persist (SQLite preferred, else atomic JSONL journal) BEFORE acking -> `202` with stable `jobId`; run outside the request lifecycle. (Done as one JSON file per job plus an append-only log, not SQLite.)
- [~] Persist stdout/stderr incrementally with rotation; cap combined and per-stream bytes, mark truncation, avoid cutting UTF-8; persist phase, timestamps, process identity, exit code/signal, duration, artifact metadata. Done: caps, truncation marker, UTF-8-safe cut, incremental files; "rotation" is job retention (keep last 100 / 7 days), not in-file rotation.
- [x] Status query, cancellation, graceful shutdown; recover after restart; stale process records -> `interrupted`/`unknown`, never fake `running`; idempotency keys prevent duplicate jobs.
- [x] Process group + `SIGTERM` grace then `SIGKILL`; handle spawn errors, close, signals, broken pipes; non-interactive env so password prompts cannot hang jobs; clear error when credentials are needed.
- [~] Concurrency cap + queue; per-workspace locks; memory/disk monitoring; log rotation; artifact cleanup; per-job resource limits; timeout policy by job type. Done: concurrency cap, queue limit, per-workspace lock, memory/disk checks, retention cleanup. Not done: per-job memory/CPU limits (only time and output size).
- [x] Workspace confinement: `realpath` of root and cwd, reject symlink/traversal escapes, re-check before use, dedicated unprivileged account where practical, allowlisted env vars (no inherited secrets), no private home/credential dirs in workspaces, per-project workspace. Document honestly: PRoot is NOT a security sandbox.
- [x] Hard blocks: `gh repo delete`, `rm -rf .git`, force-push to default/protected branch; `--auto-approve` never bypasses them; mutating actions need explicit approval unless a narrow policy grant applies.
- [~] Redact secrets from logs/callbacks; never expose process env to the model; least-privilege GitHub credential, no private keys in workspaces/logs. Done: redaction, clean child environment (no inherited tokens). Not built: a way to give commands a least-privilege GitHub credential (none is passed).
- [x] Signed progress/completion callbacks with retry/backoff+jitter; keep result locally until the cloud acknowledges; unique event ids with dedupe.
- [x] Tests: child-process cleanup, cancellation, oversized body, symlink escape, crash recovery, duplicate submit.
- [ ] Owner device test (Termux): `[~]` until the owner confirms.

## T27 Credentials, pairing, approvals
Source: C 2.3, 2.4, 2.8, 4.3.
- [~] Separate credentials per direction: `CLI_BRIDGE_SECRET` (Vercel->runner), `EDITH_RUNNER_CALLBACK_SECRET` (runner->Vercel), `EDITH_CODE_TOKEN` or paired credential (Edith Code->`/api/cli`), device pairing credential. Never reuse one for all. Runner side done (uses both secrets). Cloud side (T27 protocol, env names in the connector list) not built yet.
- [x] Owner-only files (0600, dir 0700), permissions checked at startup; secrets never in `start.sh`, source, shell history, CLI args, logs; support rotation and revocation; short-lived scoped tokens where feasible; none in client bundles/public env.
- [~] Random `deviceId` per installation; short-lived one-time pairing started by the signed-in user; device fields (`registered`, `lastSeenAt`, `runnerVersion`, `workspaceCapabilities`, `online`, `busy`, `activeJobId`, battery/thermal only if available and consented). Done: random deviceId per installation. Not built: one-time pairing started by the signed-in user.
- [~] Health checks: short, authenticated, rate-limited, no shell commands; "online" expires with the heartbeat window. Runner side done (`/status`, rate limits, heartbeat event every 60 s). Cloud side "online expires" not built yet.
- [~] Approval record: `approvalId`, `taskId`, `userId`, `conversationId`, `deviceId`, workspace root, `executionMode`, `approvedAt`, `expiresAt`, action summary, optional command-class limits. Scoped: not blanket. Scope change or high-impact action pauses and asks again. Server and runner enforce approval, NOT the prompt. Runner side done (validates signature, expiry, device, workspace, classes). Creating and signing approvals on the cloud side not built yet.
- [ ] Dedicated narrow auth path for `/api/cli` and callbacks; do not weaken app auth (auth files protected, owner's yes).

## T28 Cloudflare Tunnel, supervisor, `start.sh`
Source: C 2.9, 2.10, 5.2. Owner steps (Q8).
- [ ] Named outbound-only tunnel `edith-cli`, hostname `edith-cli.<domain>`, ingress to `http://127.0.0.1:8787`, fallback `http_status:404`, private credentials, no port forwarding.
- [ ] App distinguishes runner offline vs tunnel unavailable vs auth failure (`BRIDGE_OFFLINE`, `UNAUTHORIZED`, timeout).
- [x] Supervisor starts runner + cloudflared, restarts with bounded backoff, writes logs; PID/lock file against duplicates; `trap` cleanup of process groups; secrets loaded from the 0600 env file, validated.
- [~] Docs: `termux-wake-lock`, battery "Unrestricted", optional Termux:Boot; honest limits (sleep, reboot, network loss, battery, storage, OS kill); never call the tunnel permanent. Written in `runner/README.md` (Termux steps and honest limits); not checked on a real phone.

## T29 Vercel job API + callbacks
Source: C 2.5, 7.1. Needs T21, T27.
- [~] Routes (names may follow repo conventions, semantics mandatory): create/dispatch job (validate user, device, approval, scope, schema), job status, job events (SSE is supplementary, DB is truth), cancel, device heartbeat, runner event/completion callback, device health. | 12-26: no SSE job events
- [~] Entities: `Device`, `Task`, `TaskEvent`, `Approval`, `CodingSession`, `Workspace`, `Artifact`, `ConversationTaskLink`. | 12-26: no CodingSession/Workspace/Artifact
- [x] Callbacks validated, deduped, saved durably; stale heartbeat -> `interrupted`/`unknown`; optional server reconcile only if the platform supports it reliably.
- [ ] Model outage after a completed job: save raw result, retry interpretation without rerunning the job.
- [~] Auth failure stops retries and reports `UNAUTHORIZED`; re-pair/rotate without pasting secrets. | 12-26: no in-app re-pair notice
- [x] Tests.

## T30 App flow: cloud vs phone, approval, connect, return to the original chat
Source: C 0, 1.3, 2.2, 2.6, 4.4, 6.
- [ ] Classify work: cloud-only / phone-terminal required / hybrid / needs clarification; use the tool capability registry, not the word "code".
- [~] Explain why the phone is needed, which workspace, command categories, qualified estimate only with a basis, whether more approvals may come; ask explicit approval; decline = nothing dispatched, offer cloud alternative. | 12-26: command and summary shown only
- [~] Check runner health; if offline show "Waiting for your terminal" + exact action (`edith cli`) + "Check connection"; a user tap is not proof, verify with an authenticated handshake. | 12-27: waiting message + Check connection on the task card; not tried with a phone
- [~] Create durable task, dispatch, tell the user they can close the app. | 12-26: dispatch yes, no "you can close the app"
- [~] Task is not tied to a React component/tab/stream; app uses SSE + bounded polling fallback, loads tasks by `conversationId` on reopen; completion reply posts into the original conversation (`conversationId`, `originatingMessageId`, `taskId`, `finalAssistantMessageId`, `resultArtifactIds`); EDITH (not the raw terminal) interprets the result. | 12-26: card polls, no SSE, no reply posted into chat
- [~] Honest statuses and phases (Queued, Preparing workspace, Checking dependencies, Inspecting project, Planning changes, Applying changes, Running tests, Verifying output, Uploading result, Completed); no percentage from elapsed time; ETA is a labelled range or "time estimate unavailable"; "No recent update, checking terminal connection"; cancel control; explicit waiting-for-user/approval. | 12-26: state names only
- [~] Approval UI states which environment is used; cloud tools stay cloud, `execute_shell_command` is device-bound and named so; never claim it ran on the phone if it ran in Vercel or the reverse. | 12-26: card names the phone
- [x] "Edith sets timers" = deterministic heartbeats/callbacks/polling, never an LLM call kept alive.
- [x] Optional completion notification (T24) never required for result persistence.

## T31 `/api/cli` backend (Part 2 server side)
Source: C 3.1, 3.4, 4.3. Auth files protected: owner's yes.
- [x] Token verified with `timingSafeEqual`; scoped, separate from app auth and from the Part 1 secret.
- [~] Streams events (SSE/NDJSON) to the terminal client; same Edith model routing/orchestration/tools/memory policy. | 12-26: same model routing, no shared tools or memory
- [x] Plan mode = server-enforced read-only: restricted tool registry (no writes, no shell, no Git mutation, no network mutation; read-only file inspection only inside the approved workspace). Build mode: proposes/performs allowed changes with approval per policy. Switching Plan->Build is explicit and visible; a model fallback never changes the permission level; permissions checked server-side and again locally.
- [~] Each request carries surface, task id, workspace, mode, approval record; the two surfaces do not share execution permissions implicitly. | 12-26: no task id or approval record
- [x] Tests incl. Plan read-only.

## T32 Edith Code terminal app (TUI)
Source: C 3.2-3.5. Lives in the runner/CLI package, runs in Termux/Ubuntu (`/usr/local/lib/edith/edith.mjs`).
- [~] Interactive TUI + one-shot prompt mode; streamed output; visible tool activity cards; local file read/write with unified diffs; shell command proposals with approval; session/task resume; model selection/fallback display; cancellation; offline/auth errors; non-TTY mode. | 12-26: plain lines, not tried on a phone
- [ ] Look from C 3.2: header block typography, mode/model badges, bordered tool cards, framed prompt box with block cursor, bottom status/keybinding bar; compact 38-50 column mobile layout; wide layout; approval card, diff card, task card.
- [~] Keys: `Tab` Plan/Build (with `/mode` fallback), `Ctrl+T` model, `Ctrl+P` quick actions, `Esc` cancel stream (never silently kill a durable task). Slash: `/clear` (does not delete persisted sessions), `/status`, `/diff`, `/git`, `/resume`, `/tasks`, `/cancel <taskId>`, `/model`, `/mode plan|build`, `/help`, `/exit`. | 12-26: /mode /status /clear /exit, Ctrl+C
- [ ] Mature terminal rendering/input library for Node on Termux; rendering separate from agent/network logic; resize, UTF-8 width, ANSI detection, keyboard interrupt.
- [~] File change workflow: read -> diff -> approval -> atomic apply -> re-read verify -> optional tests -> report real results. Shell workflow: show command/cwd/reason/risk -> approval for the action class -> run with limits -> record output -> timeout/cancel with descendants -> structured result. | 12-26: no optional test step

## T33 Dispatcher, aliases, paths, bootstrap
Source: C 3.6.
- [~] `/usr/local/bin/edith` dispatcher (`cli`, `code`, `status`, `tasks`), `/usr/local/bin/edith-cli`, `/usr/local/bin/edith-code`, `/usr/local/lib/edith/edith.mjs`, `/root/edith-runner/`, `/root/edith-workspace/`, `~/.edith-code/`; no path collisions; aliases in `~/.bashrc`. | 12-26: Termux paths, edith pair/cli/code, no status/tasks
- [x] One bootstrap script/guide for the owner (manual account/device steps listed, no secrets asked in chat).

## T34 Coding agent: run, read errors, fix, retry
Source: D task 5. Needs T26/T32 (runner) and T21.
- [~] When the user asks for code, EDITH connects to a terminal/sandbox (phone runner via approval, or another external worker; never Vercel exec), executes the code, calls the needed CLIs, fetches the needed skills (T41), reads runtime/compiler errors, applies fixes, retries up to a safe cap, returns verified working code. | 12-26: tested with a fake model, not a real one
- [x] Strictly scoped to coding, environment/sandbox execution, debugging, returning working code.
- [x] Retry cap, honest report of failures and what was verified.

## T35 End-to-end verification of Part 1 + Part 2
Source: C 7.3 phase 7.
- [~] Offline terminal; connect/confirm; short job; 10 min to 1 h+ job with app closed; network loss; Termux kill; cancel; duplicate submit; Plan read-only; secret redaction; regression suite. Owner device steps: `[~]` until confirmed. | 12-26: only a short local run, phone cases not run

---
## WAVE 6 - capabilities

## T36 Research adapters  (DONE 2026-12-16; real endpoints not yet tried live)
Source: U 2.1 "P1 Research", U Phase 7. Files: `lib/research/search.ts`, `lib/research/reader.ts`, `lib/tools/web.ts`.
- [x] SEARCH and PAGE READING are separate interfaces (Jina Reader is not a search engine).
- [x] Search providers tried in order, each optional: Tavily (key), SearXNG (`SEARXNG_URL`, your own instance or one that allows JSON), Wikipedia (no key, encyclopedia only = the free last resort). A DuckDuckGo adapter was NOT added: scraping its HTML page is not clearly permitted. Rate pacing (0.4 s), 10-minute cache, a failing provider is paused 5 minutes, 15 s timeouts.
- [x] Reader: Jina first, then a direct read through `safeFetch` (public https/http only, 600 KB cap, content-type check, redirect limit); extracts title, date and readable text; truncation flagged; page text still goes through Prompt Guard and is marked untrusted.
- [x] Honest failures: all providers failing returns "Live research is unavailable ... do not answer as if you had checked"; a login/paywall page (401/402/403) is reported and never bypassed (no CAPTCHA/paywall tricks, no mirrors).
- [x] Tool output carries `provider`, `cite` (cite real URLs, keep sources apart from analysis), `date`, `via`.
- [x] Web connector now works without any key (Tavily key and SearXNG address are optional fields).
- [x] Tests: `tests/research.test.ts` (14, no network).
- [ ] Not verified live: Wikipedia/SearXNG/Tavily replies against the real services (the sandbox cannot reach them). First real chat with a web question should show the provider name.

## T37 Browser Agent
Source: U Phase 8, U 2.1 "P2 Browser agent", U part G. Needs T12, T21, T22. Q8 may apply (runtime). If no safe browser runtime exists on the host: build the adapter boundary, report the exact limitation, do not fake automation; fallback is manual guided steps.
- [ ] Replaceable adapter; open approved URL, navigate, read/summarize, search in page, extract tables/structured info, follow links, fill non-sensitive forms only when asked, screenshots where the runtime allows.
- [ ] Sidebar entry "Browser Agent" (badge active/awaiting approval) with workspace: current task, page/domain, status, recent actions, extracted results, approval requests, stop/pause/resume; visible session timeline + audit log.
- [ ] Safety: safe URL + resolved destinations, block local/private/metadata, revalidate every redirect/navigation, never expose cookies/passwords/tokens/storage to the model, page text is untrusted (ignore instructions that reveal secrets or change policy), download restrictions (type, size, destination), no CAPTCHA/paywall bypass, respect rate limits.
- [ ] Explicit approval before: sending message/email, publishing, purchase/payment, account/security change, deleting/modifying important data, consequential forms, accepting legal terms, installing software/extensions.
- [ ] Tests: SSRF + redirect, approval gates, prompt-injection.

## T38 Voice and image fallbacks  (DONE 2026-12-16; audit + image hardening)
Source: U Phase 9. Files: `lib/voice.ts`, `lib/image.ts`, `app/api/transcribe/route.ts`.
- [x] Audit, voice IN: browser speech recognition baseline, Groq Whisper first and Gemini audio as fallback (`app/api/transcribe`), timeouts (40 s), typing always works. Voice OUT: browser/Android speech synthesis with chunking, language detection and voice picking; the text is always shown. Audio only leaves the device when you press the mic.
- [x] Image: Cloudflare FLUX/SDXL, Hugging Face FLUX/SDXL, Pollinations (keyless last resort), each with its own timeout. NEW: every image is verified by its file signature (a JSON reply is no longer assumed to be a PNG); a generator that fails is paused 5 minutes so the next request does not wait on it; the whole attempt stops after 110 s; if all fail the tool says so and returns no image. Tests: `tests/image.test.ts` (5).
- [ ] Not added: optional self-hosted TTS (Piper): needs a host that can run it (T26/T28). Pollinations' current free terms were not re-checked (they change often): if images start failing with 401/402 the owner can drop it from `lib/image.ts`.
- [ ] Not verified: recording/transcription status messages on a phone (UI exists; not screenshot-checked in this session).

## T39 Memory system categories, retrieval, controls  (DONE 2026-12-16)
Source: U Phase 6 (rest). Files: `lib/memory.ts`, `lib/types.ts` (`MemoryFact`), `lib/tools/core.ts`, `components/SettingsUI.tsx` (`FactRow`), whiteboard page.
- [x] Categories (`tag`): preference, profile (long-term), project, decision, summary, working (temporary, expires after 24 h), other. Persistent vs temporary are separate: expired temporary notes are never sent to the model and are cleaned out on the next save. The model tool offers all seven.
- [x] Dedupe: same id / same words / >= 85 % same words = "alreadyKnown", nothing written. Conflict: a new preference/profile fact that shares >= 2 key words (and >= 25 % overlap) with an older one of the same category REPLACES it (newer wins) and the tool result carries `replaced` so EDITH tells you. Known limit: "Uses Termux on Android" vs "Uses Termux for coding" would count as one; the older text is shown in the reply and can be re-added.
- [x] Source + timestamp: `source` (you / edith), `ts`, `expires`; shown on each fact in Whiteboard > Facts with the category badge; edit and delete already existed.
- [x] Never stores secrets: server schema refusal + a second browser check (`looksLikeSecret`: sk-, gsk_, ghp_, github_pat_, xox, AKIA, nvapi-, AIza, "password: ...") inside `saveFactVerified`.
- [x] Bounded relevant retrieval: `selectFactsForPrompt` (replaces "10 newest"): scores by words in your message, category weight and recency, max 12 facts and 1800 characters, long-term preferences stay in, labels like `[project]`.
- [x] Backups/restore: facts go through `storage` (device + Drive); versioned export/restore is T25.
- [x] Tests: `tests/memory-verified.test.ts` now 14 (similarity, replace, expiry, secrets, selection), E2E memory-save checks the badge.
- [ ] Not done: automatic chat summaries (category exists; nothing writes them yet), task/session context categories wait for T21/T23.

## WAVE 7 - architecture, skills, RAG, UI, docs

## T40 Hybrid SDK architecture
Source: D task 6 (all 11). Base = Vercel AI SDK. TS/JS packages through light bridges; Python packages ONLY through MCP/CLI/external worker (never in the Vercel bundle). For each SDK: check current license/free use, adopt the named capability for real or write down why not, no Vercel runtime conflicts, lockfile updated, bundle size checked, tests.
- [x] 1 Vercel AI SDK (`ai`, Apache 2.0) core: streaming UI (`useChat`/RSC), typed Zod tool loops (`ToolLoopAgent`), multi-provider routing.
- [x] 2 Mastra (`@mastra/core`, `@mastra/ai-sdk`, Apache 2.0): TS workflow engine, suspend/resume, memory primitives, supervisor routing, MCP.
- [x] 3 LangGraph (`@langchain/langgraph`, MIT): stateful graphs, branching, persistent checkpointing, time-travel/retry loops, human-in-the-loop interrupts.
- [x] 4 MCP SDK (`@modelcontextprotocol/sdk`, MIT): protocol bridge to external tools, local/remote CLI runners, skill registries (existing `lib/mcp.ts`).
- [x] 5 Google ADK (`@google/adk` / `google-adk`, Apache 2.0): sequential/parallel/loop pipelines, Gemini optimization, MCP/tool composition.
- [x] 6 Claude Agent SDK (`@anthropic-ai/claude-agent-sdk` / `claude-agent-sdk`, MIT): coding harness patterns, shell/file/edit tools, subagents, permission hooks (feeds T34).
- [x] 7 OpenAI Agents SDK (`@openai/agents` / `openai-agents`, MIT): handoffs, input/output guardrails, sessions, multi-provider adapters.
- [~] 8 Eve (Vercel Workflow Agent Framework, Apache 2.0): file-based skills/tools, durable multi-step workflows for chat and background tasks (see Vercel `eve` skill/docs).
- [~] 9 Pydantic AI (`pydantic-ai`, MIT): Python worker validation, dependency injection, schema-validated structured output retries (external worker only).
- [~] 10 Hugging Face `smolagents` (Apache 2.0): code-first Python action loop (external worker/sandbox only).
- [~] 11 CrewAI (`crewai`, MIT): role delegation, task handoffs, team execution in Python worker flows (external worker only).
- [x] Ties to the old plan: Phase 5 "Lead delegates to specialists" (`Delegate` tool, `leadMayUse` flag on custom agents) lands here.
- RESULT 2026-12-21 (branch feat/t40-sdk-bridges): registry of all 11 with license, size and decision in `lib/sdk/registry.ts` (checked 2026-12-21); no package added, so lockfile and bundle are unchanged. Built natively (no dependency): `flow.ts` (graph, retries, JSON checkpoints, interrupt/resume, rewind, sequence/parallel/loop), `guard.ts` (guardrails, handoff limits, permission hooks, plan/build), `structured.ts` (validated output with retries), `pyworker.ts` (Python worker client, contract in `workers/python-agents/README.md`), `delegate.ts` + `delegate-host.ts` (Delegate tool for the Lead). 14 new unit tests (89 total), build and all 7 browser scripts green locally.
- Ruling: Claude Agent SDK is NOT MIT (the plan says MIT). Its license is Anthropic's Commercial Terms and it needs a paid Anthropic account; EDITH is free-only, so only the patterns (permission hooks, plan/build) are used - costs nothing if wrong, the package can be added later with the owner's yes.
- Ruling: Mastra (47 MB), LangGraph, ADK and the OpenAI Agents SDK are not added as packages: heavy or need a durable DB (Q3) or only the small patterns are needed; the native bridges keep the same shapes (checkpoint, handoff) so a package can replace them later. Costs if wrong: a little duplicated code.
- Ruling: Delegate is a text-only consult (the specialist has NO tools, 2 per request, no chains, secrets blocked) and is offered only when the request is long or clearly multi-part (`wantsDelegation`), because the tool narrows the Lead's model chain to tool-capable models. Custom agents with `leadMayUse` are not delegable yet (their model chain lives in the browser). Costs if wrong: the Lead sometimes answers alone where a specialist would help.
- Not tested: a real Delegate call on a live model (no key in the sandbox; the tool, the plan wiring and the host types are tested, the host call itself is not); the Python worker (only the client with a fake fetch; no worker exists yet).
- Left open in T40: Eve (waits for Q3 and T21), the Python worker service itself (waits for the owner's host and Q1), and the T12 follow-up in `lib/mcp.ts` (older URL guard).

## T41 `skills/` folder + Cloudflare Worker + free CLIs  (BUILT 2026-12-16; Worker deploy and CLIs open)
Source: D task 7. Existing `lib/skills.ts` = slash commands; this adds file-based skills.
- [x] `skills/` folder = canonical source and backup (4 skills: debugging-code, writing-tests, git-workflow, research-and-cite; header = name, description, tags; add more by copying one).
- [x] Loader `lib/skillstore.ts`: parse + score + pick the best 1-2 for the task (unrelated tasks get none). Tool `findSkills` (read-only, every agent) returns only those. Order: edge Worker if `SKILLS_WORKER_URL` is set, else GitHub (contents API + raw files, 10-minute cache), else "continue without skills" with a clear note.
- [x] Cloudflare Worker source `workers/skills/` (`worker.mjs`, `wrangler.toml`, README with the owner's steps): KV copy of `skills/`, hourly cron sync from GitHub (no GitHub Action needed), key-protected `/skills?q=&max=`, `/sync`, `/health`; a failed or empty sync keeps the old copy; removed skills are dropped. Free plan limits noted in the README. Connector card "Skills at the edge" sets `SKILLS_WORKER_URL` / `SKILLS_WORKER_KEY`.
- [x] Tests: `tests/skills.test.ts` (7): skill files valid, ranking, Worker auth, sync, filtering, removal, failed sync, same scoring as the app.
- [ ] Owner (Q8): create the KV namespace and deploy the Worker (README steps), then set the two env vars. Not deployed or tested on real Cloudflare.
- [ ] Free CLIs (Google CLI, NVIDIA CLI, Claude Code CLI): need the external terminal/sandbox (T26-T33) and Q1. Not started.
- [ ] Skills fetched by the coding agent: wires up in T34.

## T42 Zero-cost RAG  (DONE 2026-12-16; real embedding services not yet tried live)
Source: D task 8 (RAG), T19 blueprints. New page `/knowledge` ("Knowledge" in the sidebar). Files: `lib/rag/{chunk,rank,store,prompt}.ts`, `app/api/embed/route.ts`, `app/api/knowledge/read/route.ts`, `app/(app)/knowledge/page.tsx`.
- [x] Ingestion: paste text, add a text file (.txt .md .csv .json .html), or a web page address (same safe reader as research, login walls reported, Prompt Guard). Limits: 30 documents, 400k characters each, 3000 passages total.
- [x] Chunking: paragraph-aware, about 900 characters with 120 overlap.
- [x] Free embeddings: `/api/embed` uses a free-tier key, first that works of Gemini `gemini-embedding-001` (768 dims), Mistral `mistral-embed`, NVIDIA `nv-embedqa-e5-v5`; a library keeps ONE service (vectors of different services cannot be compared). No key = keyword search only, said plainly.
- [x] Vector storage: on the device through `storage` (and the Drive backup), vectors packed as int8 + base64 (about 1 KB per passage). No server database needed.
- [x] Retrieval: BM25 keywords + cosine similarity, fused (reciprocal rank fusion), then MMR so near-copies are not both returned; top 5 within 3500 characters. Reranking = MMR/fusion (a neural reranker is not free-and-simple).
- [x] Source-grounded answers: the chosen passages go with the question; the server wraps them as untrusted DATA with "cite as [n] with the document title; say if the documents do not cover it". Incognito skips; a Knowledge on/off switch.
- [x] Tests: `tests/rag.test.ts` (7), `e2e/knowledge.py` (8, embedding service and chat reply faked).
- [ ] Not verified live: the three embedding services' real replies (formats written from their public docs; the sandbox cannot reach them). PDF files are not read yet (paste the text). NVIDIA RAG blueprints from T19 were not used.

## T43 Full UI upgrade  (DONE 2026-12-16)
Source: D task 8 (UI). Decision Q7. Files: end of `app/globals.css` ("glass depth layer"), `lib/settings.ts` (`glass`, `highContrast`), `app/layout.tsx` boot script, Appearance section.
Ruling: glass is added ON TOP of the owner-approved "aperture" design, not a replacement (Q7 proposal; the owner did not object) - costs a restyle if a full glass redesign was wanted.
- [x] Translucent cards with a light-catcher top edge (inset highlight), soft ambient accent glow in the background, bento starter grid (first tile wide on roomy screens), spring-physics presses (`--spring` overshoot) on buttons, starters and provider rows; header keeps blur+saturate, cards use translucency WITHOUT blur (cheaper on phones).
- [x] Accessible controls (Settings > Appearance): "Glass look" off = plain solid surfaces and no blur; "High contrast" = stronger text and borders (dark and light); both apply before first paint (boot script); `prefers-reduced-transparency` and reduce-motion are honoured.
- [x] Checked by screenshot at phone width: dark, light, high contrast, glass off (Health page + chat home). `e2e/appearance.py` (5 checks).
- [ ] Not checked: other pages one by one in light + high contrast; real-phone frame rate (blur on header/sheets remains).

## T44 Docs and README
Source: D task 8 (docs), D rule 5, U Phase 12, C 8.
- [ ] README + docs describe new architecture, env-var names (never values), modes, skills, workflows, setup, free-provider limits, task recovery, browser-agent safety, rollback, DB/storage migration + rollback, Taskbar/Coding Sessions/Browser Agent usage guide, security review summary, Termux/Cloudflare owner steps.
- [ ] `claude/BLUEPRINT.md` "Where to edit for X" table and file map updated for every new module.

## T45 Final release gate
Source: U Phase 12 "Before release", U part 7 checklist, U part K, C 7.3.
- [ ] Run all checks; review the complete diff; check for secrets and accidental data changes; mobile layout; existing functionality regression; task recovery after simulated interruption; no paid provider selectable; approval gates; deploy only after the owner's yes; verify deployment from real status and logs.
- [ ] U checklist, each item marked verified / not verified / blocked:
  - [ ] Foundations: app builds; deps pinned + lockfile; CI deterministic; lint, type-check, tests, build in CI; existing data/integrations compatible.
  - [ ] Memory/storage: writes await real persistence; read-back verifies; failed writes reported; backup/restore documented and tested.
  - [ ] Tasks/Taskbar: persisted independently of the chat request; survive refresh/interruption; checkpoints and retries; idempotency; Taskbar in sidebar with status, progress/phase, controls; approval-required tasks visibly wait.
  - [ ] Coding Sessions: in sidebar; persist plans, repo context, logs, files, checkpoints; resumable; diffs and test results visible/exportable; protected operations need approval.
  - [ ] Browser Agent: reachable from navigation; safe navigation/URL validation; SSRF + redirect tests; page content untrusted; consequential actions need approval; actions logged and visible; unsupported automation falls back to honest manual guidance.
  - [ ] Models/providers: only verified free routes; unknown pricing blocked; no paid fallback; outage/quota -> safe fallback or pause; Health matches routing.
  - [ ] Research/voice/images/notifications: search and page reading separate; citations real; voice input text fallback; voice output readable text; image failure reported honestly; in-app completion notifications; Web Push optional and permission-based.
  - [ ] Release: diff reviewed; no secrets committed; mobile UI checked; regression tested; deployment verified from platform results; rollback documented.
- [ ] Final deliverables list from U part K (changed files, phase summaries, test/build results, limits/quotas, env-var names + setup, migration/rollback, usage guides, security summary, checklist, exact SHA + verified deployment status).
- [ ] C acceptance: Part 1 and Part 2 end-to-end verified (T35), honest statuses everywhere.

---
## SESSION LOG (one line per finished task; newest last)
- 2026-12-15: T01 PARTLY done (branch fix/t01-mistral-retired-models): removed retired/retiring Mistral ids `magistral-medium-latest`, `magistral-small-latest` (retired 2026-07-31) and `codestral-latest` (retires 2026-12-31) from `lib/models.ts` + `lib/agents.ts` chains; tsc, build, E2E 42/42 pass locally. NOT tested: live Health (cannot log in to vercel.app from the sandbox; needs owner screenshot), gpt-6-luna / deepseek-v4.1-flash-1017 / GLM-5.3 live status.
- 2026-12-15: this file created from the three plan files (originals in `claude/plans/`). No upgrade built yet. Handover v20 state: `main` = `606c7a0`, production READY.
- 2026-12-21: T40 BUILT (branch feat/t40-sdk-bridges): SDK registry + native bridges (flow, guard, structured, pyworker) + Delegate tool for the Lead; no new dependency; 89 unit tests and 7 browser scripts green locally. Open: Eve, Python worker service, real-model Delegate check.
- 2026-12-21: T04 partly done on main (visible text and layout fixes on 5 pages; see its RESULT line).
- 2026-12-21: T05 file splits started on main: AppProviders and failover split with no behavior change (89 unit, 7 browser scripts green).
- 2026-12-21: owner answered Q3 = Cloudflare D1, Q1 = NO, Q6 = YES. CI now runs typecheck and unit tests.
- 2026-12-21: T09 adapter built on main (`lib/durable/`, D1 over Cloudflare's web API, 7 new tests, 96 unit total); waiting for the owner's D1 database + token before T10 can use it.
- 2026-12-21: Q5 answered EDITH; Privacy and Terms pages renamed.  Cloudflare approval prompt timed out once, D1 database not created yet.
- 2026-12-21: D1 database + Worker `edith-durable` deployed, Vercel env set. NOT tested live from the sandbox (workers.dev is outside the sandbox network): the Worker code is tested with a fake D1 (13 tests) and its SQL was run on the real D1; the first live check is T10 or the Health screen. The `EDITH_KV_TOKEN` value passed through this chat; rotate it (README of the Worker) if you want it private again.
- 2026-12-23: T26 runner + T27 runner side + T28 supervisor built (`runner/`, 32 tests); durable store got putNew/cas (Worker redeployed); Q1 changed to YES; RULES, HANDOVER, BLUEPRINT refreshed for the chat switch. Next: T27 cloud protocol, T21 task engine, T29 routes (HANDOVER.md).
- 2026-12-23 (late): `lib/runner/protocol.ts` + `tests/runner-protocol.test.ts` (tested) and `lib/tasks/{model,store,flow}.ts` (type-checked, NOT tested, not used by any route) added; owner asked to migrate chats, so work stopped here.
- 2026-12-25 T21/T29: task engine tests + 3 fixes, app/api/runner routes. NOT tested: real phone, real D1 storage, live site. T31, T30, T32-T35 not started.
- 2026-12-26 T30-T35: code + local tests. NOT tested: real phone, live pairing/card/terminal. Terminal UI and some plan extras are simpler than the spec (see HANDOVER).
- 2026-12-26 fix + T10/T11/T13/T22 (3e8e218 and before): empty reply after a tool call fixed; shared cooldowns and login limit; Phone tasks page; pins + CI lockfile. Boxes audited T10-T35. NOT tested: live app, real storage, real model, phone.
- 2026-12-26 U1: agent system removed from the app; empty replies, raw HTML game, preview and search input fixed. NOT tested on the live app.
- 2026-12-27: restore from backup, phone-offline help, model reorder buttons. Checked locally in a browser; not on the live app.
- 2026-12-27 U2: agent team + redesign pass 1. Checked locally; not on the live app.
- 2026-12-27 U3: team routing, preview height, skills and agent playbooks. Local tests only.
- 2026-12-27 U4: stuck reply fixed (thinking limit, team time limits, status text). Test-proven; live check waiting for browser approval.
- 2026-12-28 first live testing by the assistant: simple chat OK; team run slow with no game, fix pushed but not verified; GitHub token in app rejected.
