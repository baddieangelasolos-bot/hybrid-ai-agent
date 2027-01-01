# TODO: the single list of unfinished work

Only unfinished items live here. `[ ]` not started, `[~]` partly built. When an item is finished and verified, delete it (and an emptied section) and add what it does to `claude/ARCHITECTURE.md`, in the same commit. Work one item at a time.

Order: the owner's newest request, then the first item below that needs no owner. The plan files in `claude/plans/` are the full spec (**D** draft plan, **U** upgrade plan, **C** CLI plan); a section's `Source:` line points there.

## Waiting for the owner
- New `GITHUB_TOKEN` in Vercel, then redeploy (the in-app repo tools fail with 401).
- Phone setup (`runner/README.md`): the runner and Edith Code have never run on a phone.
- Real checks: play a generated team game, install the app, try a whiteboard note in a chat.
- Optional keys and hosts: NVIDIA, Cloudflare, Hugging Face, Ollama.

## U2 Agent team and redesign
- [~] Not tried with real models on the live app
- [~] Redesign pass 1: home agent row, starter board, composer, bubbles, background, focus, reduced motion. Chat messages, sidebar, settings, health and history pages still need their own pass
- [~] Taller game preview with Full screen; agent row scrolls in one line (not tried on the phone)
- [~] Verify live: team card and Preview confirmed 2026-12-29; playability not confirmed
- [ ] New `GITHUB_TOKEN` in Vercel (owner): the app's current one is rejected (401)
- [ ] Redesign pass 2 after the remaining features are built (owner asked)

## T01 Live Health check and red models
Source: HANDOVER v20 section 3 items 1-2.
- [ ] Ask the owner for (a) a screenshot or recording of `/health` on the live app after the v20 deploy. (Token and app password are given by the owner in chat when needed; never stored.)
- [~] `mistral-large-4-0` id is VALID (Mistral docs list `mistral-large-4`, `mistral-large-4-0`, `mistral-large-latest`; status Public Preview, 1M context). Owner's recording confirms "Not in Mistral's current model list for your key": the key does not have this preview model, so it is skipped automatically (no fix needed). The cause is the free plan/key, not the id: needs the owner's /health screenshot. Retired ids removed (see Session Log). Not changed: ctx 256000 in `lib/models.ts` (docs say 1M; free input limit unverified).
- [ ] Does SambaNova GLM-5.3 answer fast with `reasoning_effort: low` (`lib/failover.ts` fetch wrapper)?
- [~] DeepSeek: the owner's test showed "DeepSeek V4 Pro: Insufficient Balance" (no credit). Health still lists it Ready. Stays last in chains until Q2 is decided; recommendation: remove it.
- [ ] Confirm the "Local backup mode" banner is gone (Google Drive published).

## T02 PWA install check
Source: HANDOVER v20 item 3.
- [ ] Owner tests install from https://hybrid-ai-agent.vercel.app in Chrome (Menu > Install app).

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

## T05 Housekeeping
Source: HANDOVER v20 items 6-7.
- [~] Split files over ~15 KB. DONE 2026-12-21: AppProviders 43K -> AppProviders 10K + ChatEngine 27K + appContext 5K + LoginScreen 2K; failover 33K -> failover 24K + failover-errors 6K + failover-ledger 4K (old import paths still work through re-exports). Left: ChatEngine 27K, failover 24K, ConnectorsDrawer 34K, tools/github.ts 19K, MessageView 18K, health page 18K, settings env page 17K, Composer 17K, settings [section] 16K, storage.ts 15K.

## T07 Memory persistence (P0)
Source: U 2.1 "P0 Memory persistence", U Phase 6 (first part). Files: `lib/tools/core.ts`, `lib/memory.ts`, `components/AppProviders.tsx`.
- [ ] Not tested with a real model on the live site (needs one real chat: "remember that I like short answers"). When Drive is connected, `storedOn` should say `drive`.

## T08 One provider policy for routing and Health + free-only allowlist
Source: U 2.1 "P1 Kilo", U Phase 5, U part 5, D rule 3. Files: `lib/failover.ts`, `lib/models.ts`, `lib/catalog.ts`, `lib/agents.ts`, `lib/useHealth.ts`, `app/api/health/models/route.ts`, `app/(app)/health/page.tsx`.
- [~] If no eligible provider: queue/pause the task and tell the user why. Needs the task engine (T21); today the chat shows the FailoverError list. | So far: error now says what to do; no queue/pause

## T09 Durable storage adapter + free database decision
Source: U Phase 2 "Free-tier deployment behavior", U Phase 11, U part 5.
- [~] If the durable store is down: degrade safely and say so. The store returns plain results and never throws, and `getDurableStore` is null when not set up; the part that tells the user in the app comes with T10.

## T11 Dependencies, CI, tests
Source: U 2.1 "P1 deps and CI", U Phase 12, C 5.10. (pnpm lockfile already exists.)
- [~] Add `lint` and `test` scripts. Bring the owner's earlier test suites (phase3, mcp, custom, selfmod, tools_github, router, voice; run with `npx tsx`) into the repo if the owner provides them. | So far: no lint script, old suites not brought in; lint and test scripts exist; old suites need the owner files

## T18 New provider connections: verify free models
Source: D task 11 and D rule 4, U Phase 5. Status: providers are wired (Mistral, SambaNova = "Supernova Cloud" in the plan, Experiential Labs = "Experimental Lab", DeepSeek) from handover v20; the verification/completeness part is open.
- [ ] Mistral docs (checked 2026-12-15): `mistral-medium-latest` (Medium 3.5) is deprecated 2026-10-31, retires 2027-04-30 (alternative Large 4); `mistral-small-latest` = Small 4 OK; Mistral also hosts GLM 5.3/5.4 and DeepSeek V4.1 Flash 1017 on its own API (ids `zai-glm-5-3`, `zai-glm-5-4`, `deepseek-v4-1-flash-1017`): check if free on the Experiment plan. `ministral-14b-latest` exists too.
- [ ] Check each provider's official docs/endpoints online for which models are really free with the owner's key (use free-tier aggregators only if needed to stay zero-cost).
- [ ] Add ALL verified free models to the chain/list via env vars; remove dead ids (`lib/catalog.ts` prunes).
- [ ] Re-check pricing before enabling; unknown = disabled (T08 policy).
- [ ] Document env-var names in README (T44).

## T19 NVIDIA skills, blueprints, models
Source: D task 10.
- [ ] Owner: create a free key at build.nvidia.com, add it in Connectors > AI Models > NVIDIA key. Then check Health: which of the 4 models show Ready (fix ids to the live list). Not tested with a real key.
- [ ] Official NVIDIA pages still to inspect: free-tier skills, RAG/agent blueprints (feed T42), NVIDIA CLI (feeds T41). Reject anything that needs a card or paid plan and write it here.

## T20 Local Brain
Source: D task 9. (U excludes local WebGPU/WASM inference; this is Ollama on the user's own hardware through a tunnel.)
- [ ] Not tested against a real Ollama. Owner steps (Q8, no secrets in chat): 1) install Ollama on the PC, `ollama pull llama3.2:3b`; 2) run `cloudflared tunnel --url http://localhost:11434 --http-host-header="localhost:11434"` (free, no account; the address changes each run; a fixed address needs the named tunnel from T28); 3) EDITH > Connectors > Local Brain > address `https://<that-address>/v1`; 4) Health > Local Brain ON > tap the model chip. Not supported: Local Brain models inside a custom agent's own explicit list (they are asked first anyway when ON).

## T21 Durable task engine
Source: U 2.1 "P0 task engine", U Phase 2, C 2.5 (durable task record), C 7.1. Needs T09. Current chat route has `maxDuration = 300`, so tasks must not live in one request.
- [~] States: `queued`, `planning`, `running`, `waiting_approval`, `paused`, `retrying`, `completed`, `failed`, `cancelled` (plus C states: `awaiting_approval`, `waiting_for_terminal`, `connecting`, `accepted`, `waiting_for_user`, `cancelling`, `interrupted`, `unknown`). One well-defined state machine. | So far: approval states only, no planning/paused/retrying
- [~] Task record: id, owner id, type, title, original request, plan/phase, status, progress (only if real), current step text, created/updated/started/completed times, last heartbeat, lease owner + expiry, retry count + next retry, checkpoint data, approval requirements + history, result summary + output refs, error category + safe message, idempotency key. C fields too: `conversationId`, `originatingMessageId`, `deviceId`, `surface` (`edith_app` | So far: `edith_code`), `workspaceId`, `approvalId`, `estimatedDurationSeconds`, `actualDurationSeconds`, `currentPhase`, `lastProgressMessage`, `resultArtifactIds`, `finalAssistantMessageId`.; command tasks only
- [~] Separate task creation from task execution; leases + heartbeats to recover abandoned tasks; checkpoints after meaningful steps. | So far: no leases or checkpoints
- [~] Retry only transient failures (exponential backoff + jitter), max retry policy, dead-letter/failed state; pause, resume, cancel, manual retry.
- [~] Structured, secret-redacted logs; per-user concurrency/resource limits; replaceable queue/db adapter. | So far: redaction only, no per-user limits; at most 10 open phone tasks
- [ ] Foreground worker or manual "Resume pending tasks" when scheduled background execution is unavailable (needs owner's yes for Upstash/Vercel cron if used). Do not promise background execution the host cannot guarantee.

## T22 Taskbar (left sidebar)
Source: U Phase 3, U 2.1 "P2 Task Center", U part 6, C 6. File: `components/AppShell.tsx` (`PAGES`, `NavPanel`).
- [~] Shows active, queued, waiting-for-approval, paused, retrying, recently completed, failed tasks. | So far: phone tasks only, last 20
- [~] Each row: title, status, progress only when measurable (never invented), current phase/step, last update, agent/provider when useful, short error/waiting reason. C extras: originating conversation, device/runner state, elapsed time, optional ETA range. | So far: asked/last-update times added; no progress or provider
- [~] Actions: open details, pause, resume, cancel, retry, approve/reject, view logs/checkpoints, copy result, open chat, dismiss/archive without deleting the audit record. | So far: approve, deny, cancel, copy result, dismiss (this device only), steps list; retry (new approval) and open chat added; pause and resume not built

## T23 Coding Sessions (left sidebar)
Source: U Phase 4, U 2.1 "P2 Coding Sessions", U part 6, C 6.
- [~] Create a session with goal + optional repo context; link repo, branch, commit, workspace reference.
- [~] Persist request, plan, decisions, files inspected/changed, commands, test results, logs, checkpoints, status, timeline; resume after refresh/sleep/interruption; keep sessions separate; search/filter by repo/status/date/title. | So far: goal/repo/date search added; search and stage filter added
- [~] Export patch/diff and session report.
- [~] Show proposed vs edited vs committed vs pushed vs deployed.
- [ ] C links: task IDs, Plan/Build mode, model/fallback tier, pending diffs, terminal device, timestamps.
- [ ] Safe workflow: inspect repo/branch, record baseline, feature branch, plan + affected files, small changes, tests after each unit, review diffs for secrets, approval before protected-branch ops / merge / production deploy / secret changes / destructive operations, verify commit/push/deploy from real tool output, save summary + recovery checkpoint. Detect branch drift/conflicts; keep an exportable patch if GitHub is unavailable; never put secrets in logs; never claim deploy from a push alone.

## T24 Notifications
Source: U Phase 10, U 2.1 "P2 notifications".
- [~] Event types: task completed, failed, needs approval, paused (provider quota), coding checkpoint ready, deployment verification done.
- [ ] Optional Web Push only when supported and configured; device notification only after permission; if unavailable in-app still works.
- [ ] Never claim delivery unless confirmed. SW currently only caches the shell (`edith-v20`).

## T25 Storage, backup, restore, export
Source: U Phase 11. Needs T09.
- [~] Keep Google Drive + IndexedDB paths; storage adapter in use for tasks/sessions. | So far: kept; tasks use durable storage; no coding sessions yet
- [~] Versioned exports/backups of important EDITH data; restore with conflict detection; never overwrite newer data with an older backup silently. | So far: restore from export added, never overwrites; export has no version number; settings not included; export has a version number; newer files are refused; settings still not included
- [~] Encrypt sensitive data where supported; NEVER include provider secrets in exports. | So far: exports hold no provider secrets; export file itself is not encrypted

## T26 Local runner + durable job manager (phone, Termux/PRoot Ubuntu)
Source: C 2.5, 2.7, 5.1-5.9. Q1 must be answered first. New folder (suggest `runner/`) in the repo, runs on the phone, NOT on Vercel.
- [~] Persist stdout/stderr incrementally with rotation; cap combined and per-stream bytes, mark truncation, avoid cutting UTF-8; persist phase, timestamps, process identity, exit code/signal, duration, artifact metadata. Done: caps, truncation marker, UTF-8-safe cut, incremental files; "rotation" is job retention (keep last 100 / 7 days), not in-file rotation.
- [~] Concurrency cap + queue; per-workspace locks; memory/disk monitoring; log rotation; artifact cleanup; per-job resource limits; timeout policy by job type. Done: concurrency cap, queue limit, per-workspace lock, memory/disk checks, retention cleanup. Not done: per-job memory/CPU limits (only time and output size).
- [~] Redact secrets from logs/callbacks; never expose process env to the model; least-privilege GitHub credential, no private keys in workspaces/logs. Done: redaction, clean child environment (no inherited tokens). Not built: a way to give commands a least-privilege GitHub credential (none is passed).
- [ ] Owner device test (Termux): `[~]` until the owner confirms.

## T27 Credentials, pairing, approvals
Source: C 2.3, 2.4, 2.8, 4.3.
- [~] Separate credentials per direction: `CLI_BRIDGE_SECRET` (Vercel->runner), `EDITH_RUNNER_CALLBACK_SECRET` (runner->Vercel), `EDITH_CODE_TOKEN` or paired credential (Edith Code->`/api/cli`), device pairing credential. Never reuse one for all. Runner side done (uses both secrets). Cloud side (T27 protocol, env names in the connector list) not built yet.
- [~] Random `deviceId` per installation; short-lived one-time pairing started by the signed-in user; device fields (`registered`, `lastSeenAt`, `runnerVersion`, `workspaceCapabilities`, `online`, `busy`, `activeJobId`, battery/thermal only if available and consented). Done: random deviceId per installation. Not built: one-time pairing started by the signed-in user.
- [~] Health checks: short, authenticated, rate-limited, no shell commands; "online" expires with the heartbeat window. Runner side done (`/status`, rate limits, heartbeat event every 60 s). Cloud side "online expires" not built yet.
- [~] Approval record: `approvalId`, `taskId`, `userId`, `conversationId`, `deviceId`, workspace root, `executionMode`, `approvedAt`, `expiresAt`, action summary, optional command-class limits. Scoped: not blanket. Scope change or high-impact action pauses and asks again. Server and runner enforce approval, NOT the prompt. Runner side done (validates signature, expiry, device, workspace, classes). Creating and signing approvals on the cloud side not built yet.
- [ ] Dedicated narrow auth path for `/api/cli` and callbacks; do not weaken app auth (auth files protected, owner's yes).

## T28 Cloudflare Tunnel, supervisor, `start.sh`
Source: C 2.9, 2.10, 5.2. Owner steps (Q8).
- [ ] Named outbound-only tunnel `edith-cli`, hostname `edith-cli.<domain>`, ingress to `http://127.0.0.1:8787`, fallback `http_status:404`, private credentials, no port forwarding.
- [ ] App distinguishes runner offline vs tunnel unavailable vs auth failure (`BRIDGE_OFFLINE`, `UNAUTHORIZED`, timeout).
- [~] Docs: `termux-wake-lock`, battery "Unrestricted", optional Termux:Boot; honest limits (sleep, reboot, network loss, battery, storage, OS kill); never call the tunnel permanent. Written in `runner/README.md` (Termux steps and honest limits); not checked on a real phone.

## T29 Vercel job API + callbacks
Source: C 2.5, 7.1. Needs T21, T27.
- [~] Routes (names may follow repo conventions, semantics mandatory): create/dispatch job (validate user, device, approval, scope, schema), job status, job events (SSE is supplementary, DB is truth), cancel, device heartbeat, runner event/completion callback, device health. | So far: no SSE job events
- [~] Entities: `Device`, `Task`, `TaskEvent`, `Approval`, `CodingSession`, `Workspace`, `Artifact`, `ConversationTaskLink`. | So far: no CodingSession/Workspace/Artifact
- [ ] Model outage after a completed job: save raw result, retry interpretation without rerunning the job.

## T30 App flow: cloud vs phone, approval, connect, return to the original chat
Source: C 0, 1.3, 2.2, 2.6, 4.4, 6.
- [ ] Classify work: cloud-only / phone-terminal required / hybrid / needs clarification; use the tool capability registry, not the word "code".
- [~] Explain why the phone is needed, which workspace, command categories, qualified estimate only with a basis, whether more approvals may come; ask explicit approval; decline = nothing dispatched, offer cloud alternative. | So far: command and summary shown only; card says it runs on the phone and Deny sends nothing
- [~] Check runner health; if offline show "Waiting for your terminal" + exact action (`edith cli`) + "Check connection"; a user tap is not proof, verify with an authenticated handshake. | So far: waiting message + Check connection on the task card; not tried with a phone
- [~] Task is not tied to a React component/tab/stream; app uses SSE + bounded polling fallback, loads tasks by `conversationId` on reopen; completion reply posts into the original conversation (`conversationId`, `originatingMessageId`, `taskId`, `finalAssistantMessageId`, `resultArtifactIds`); EDITH (not the raw terminal) interprets the result. | So far: card polls, no SSE, no reply posted into chat
- [~] Honest statuses and phases (Queued, Preparing workspace, Checking dependencies, Inspecting project, Planning changes, Applying changes, Running tests, Verifying output, Uploading result, Completed); no percentage from elapsed time; ETA is a labelled range or "time estimate unavailable"; "No recent update, checking terminal connection"; cancel control; explicit waiting-for-user/approval. | So far: state names only
- [~] Approval UI states which environment is used; cloud tools stay cloud, `execute_shell_command` is device-bound and named so; never claim it ran on the phone if it ran in Vercel or the reverse. | So far: card names the phone

## T31 `/api/cli` backend (Part 2 server side)
Source: C 3.1, 3.4, 4.3. Auth files protected: owner's yes.
- [~] Streams events (SSE/NDJSON) to the terminal client; same Edith model routing/orchestration/tools/memory policy. | So far: same model routing, no shared tools or memory
- [~] Each request carries surface, task id, workspace, mode, approval record; the two surfaces do not share execution permissions implicitly. | So far: no task id or approval record

## T32 Edith Code terminal app (TUI)
Source: C 3.2-3.5. Lives in the runner/CLI package, runs in Termux/Ubuntu (`/usr/local/lib/edith/edith.mjs`).
- [~] Interactive TUI + one-shot prompt mode; streamed output; visible tool activity cards; local file read/write with unified diffs; shell command proposals with approval; session/task resume; model selection/fallback display; cancellation; offline/auth errors; non-TTY mode. | So far: plain lines, not tried on a phone
- [ ] Look from C 3.2: header block typography, mode/model badges, bordered tool cards, framed prompt box with block cursor, bottom status/keybinding bar; compact 38-50 column mobile layout; wide layout; approval card, diff card, task card.
- [~] Keys: `Tab` Plan/Build (with `/mode` fallback), `Ctrl+T` model, `Ctrl+P` quick actions, `Esc` cancel stream (never silently kill a durable task). Slash: `/clear` (does not delete persisted sessions), `/status`, `/diff`, `/git`, `/resume`, `/tasks`, `/cancel <taskId>`, `/model`, `/mode plan|build`, `/help`, `/exit`. | So far: /mode /status /clear /exit, Ctrl+C; /git /diff /resume added
- [ ] Mature terminal rendering/input library for Node on Termux; rendering separate from agent/network logic; resize, UTF-8 width, ANSI detection, keyboard interrupt.
- [~] File change workflow: read -> diff -> approval -> atomic apply -> re-read verify -> optional tests -> report real results. Shell workflow: show command/cwd/reason/risk -> approval for the action class -> run with limits -> record output -> timeout/cancel with descendants -> structured result. | So far: no optional test step

## T33 Dispatcher, aliases, paths, bootstrap
Source: C 3.6.
- [~] `/usr/local/bin/edith` dispatcher (`cli`, `code`, `status`, `tasks`), `/usr/local/bin/edith-cli`, `/usr/local/bin/edith-code`, `/usr/local/lib/edith/edith.mjs`, `/root/edith-runner/`, `/root/edith-workspace/`, `~/.edith-code/`; no path collisions; aliases in `~/.bashrc`. | So far: Termux paths, edith pair/cli/code, no status/tasks

## T34 Coding agent: run, read errors, fix, retry
Source: D task 5. Needs T26/T32 (runner) and T21.
- [~] When the user asks for code, EDITH connects to a terminal/sandbox (phone runner via approval, or another external worker; never Vercel exec), executes the code, calls the needed CLIs, fetches the needed skills (T41), reads runtime/compiler errors, applies fixes, retries up to a safe cap, returns verified working code. | So far: tested with a fake model, not a real one

## T35 End-to-end verification of Part 1 + Part 2
Source: C 7.3 phase 7.
- [~] Offline terminal; connect/confirm; short job; 10 min to 1 h+ job with app closed; network loss; Termux kill; cancel; duplicate submit; Plan read-only; secret redaction; regression suite. Owner device steps: `[~]` until confirmed. | So far: only a short local run, phone cases not run

## T36 Research adapters
Source: U 2.1 "P1 Research", U Phase 7. Files: `lib/research/search.ts`, `lib/research/reader.ts`, `lib/tools/web.ts`.
- [ ] Not verified live: Wikipedia/SearXNG/Tavily replies against the real services (the sandbox cannot reach them). First real chat with a web question should show the provider name.

## T37 Browser Agent
Source: U Phase 8, U 2.1 "P2 Browser agent", U part G. Needs T12, T21, T22. Q8 may apply (runtime). If no safe browser runtime exists on the host: build the adapter boundary, report the exact limitation, do not fake automation; fallback is manual guided steps.
- [~] Replaceable adapter; open approved URL, navigate, read/summarize, search in page, extract tables/structured info, follow links, fill non-sensitive forms only when asked, screenshots where the runtime allows.
- [~] Sidebar entry "Browser Agent" (badge active/awaiting approval) with workspace: current task, page/domain, status, recent actions, extracted results, approval requests, stop/pause/resume; visible session timeline + audit log.
- [~] Safety: safe URL + resolved destinations, block local/private/metadata, revalidate every redirect/navigation, never expose cookies/passwords/tokens/storage to the model, page text is untrusted (ignore instructions that reveal secrets or change policy), download restrictions (type, size, destination), no CAPTCHA/paywall bypass, respect rate limits.
- [ ] Explicit approval before: sending message/email, publishing, purchase/payment, account/security change, deleting/modifying important data, consequential forms, accepting legal terms, installing software/extensions.
- [~] Tests: SSRF + redirect, approval gates, prompt-injection.

## T38 Voice and image fallbacks
Source: U Phase 9. Files: `lib/voice.ts`, `lib/image.ts`, `app/api/transcribe/route.ts`.
- [ ] Not added: optional self-hosted TTS (Piper): needs a host that can run it (T26/T28). Pollinations' current free terms were not re-checked (they change often): if images start failing with 401/402 the owner can drop it from `lib/image.ts`.
- [ ] Not verified: recording/transcription status messages on a phone (UI exists; not screenshot-checked in this session).

## T39 Memory system categories, retrieval, controls
Source: U Phase 6 (rest). Files: `lib/memory.ts`, `lib/types.ts` (`MemoryFact`), `lib/tools/core.ts`, `components/SettingsUI.tsx` (`FactRow`), whiteboard page.
- [~] Automatic chat summaries (opt-in in Settings, not tried with a real model). Not done:, task/session context categories wait for T21/T23.

## T40 Hybrid SDK architecture
Source: D task 6 (all 11). Base = Vercel AI SDK. TS/JS packages through light bridges; Python packages ONLY through MCP/CLI/external worker (never in the Vercel bundle). For each SDK: check current license/free use, adopt the named capability for real or write down why not, no Vercel runtime conflicts, lockfile updated, bundle size checked, tests.
- [~] 8 Eve (Vercel Workflow Agent Framework, Apache 2.0): file-based skills/tools, durable multi-step workflows for chat and background tasks (see Vercel `eve` skill/docs).
- [~] 9 Pydantic AI (`pydantic-ai`, MIT): Python worker validation, dependency injection, schema-validated structured output retries (external worker only).
- [~] 10 Hugging Face `smolagents` (Apache 2.0): code-first Python action loop (external worker/sandbox only).
- [~] 11 CrewAI (`crewai`, MIT): role delegation, task handoffs, team execution in Python worker flows (external worker only).

## T41 `skills/` folder + Cloudflare Worker + free CLIs
Source: D task 7. Existing `lib/skills.ts` = slash commands; this adds file-based skills.
- [ ] Owner (Q8): create the KV namespace and deploy the Worker (README steps), then set the two env vars. Not deployed or tested on real Cloudflare.
- [ ] Free CLIs (Google CLI, NVIDIA CLI, Claude Code CLI): need the external terminal/sandbox (T26-T33) and Q1. Not started.
- [ ] Skills fetched by the coding agent: wires up in T34.

## T42 Zero-cost RAG
Source: D task 8 (RAG), T19 blueprints. New page `/knowledge` ("Knowledge" in the sidebar). Files: `lib/rag/{chunk,rank,store,prompt}.ts`, `app/api/embed/route.ts`, `app/api/knowledge/read/route.ts`, `app/(app)/knowledge/page.tsx`.
- [ ] Not verified live: the three embedding services' real replies (formats written from their public docs; the sandbox cannot reach them). PDF files are not read yet (paste the text). NVIDIA RAG blueprints from T19 were not used.

## T43 Full UI upgrade
Source: D task 8 (UI). Decision Q7. Files: end of `app/globals.css` ("glass depth layer"), `lib/settings.ts` (`glass`, `highContrast`), `app/layout.tsx` boot script, Appearance section.
- [ ] Not checked: other pages one by one in light + high contrast; real-phone frame rate (blur on header/sheets remains).

## T44 Docs and README
Source: D task 8 (docs), D rule 5, U Phase 12, C 8.
- [ ] README + docs describe new architecture, env-var names (never values), modes, skills, workflows, setup, free-provider limits, task recovery, browser-agent safety, rollback, DB/storage migration + rollback, Taskbar/Coding Sessions/Browser Agent usage guide, security review summary, Termux/Cloudflare owner steps.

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
