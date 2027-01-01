# MAP: where things are (look up, do not read whole)

Find your task in the table, open only those files. To find a file: `grep -i <word> claude/MAP.md`.

## How the app fits together
Browser (`components/`, pages in `app/(app)/`) → `app/api/chat` → picks an agent (`lib/router.ts`, `lib/agents.ts`) and models (`lib/models.ts`, `lib/failover.ts`) → tools (`lib/tools/`) → streams back to `components/MessageView.tsx`.
Chats and settings are kept in the browser and Google Drive (`lib/storage.ts`). Shared server state is in Cloudflare D1 (`lib/durable/store.ts`). Phone commands: `lib/tasks/` (cloud) + `runner/` (phone).

## Task → files
| I want to change | Open |
|---|---|
| Agent prompts, tools an agent has | `lib/agents.ts`, `lib/playbooks.ts`, `lib/tools/index.ts` |
| Team of agents | `lib/orchestrator.ts`, `lib/sdk/delegate-host.ts`, `lib/sdk/team.ts`, `components/TeamCard.tsx` |
| Models, fallback order, slow replies | `lib/models.ts`, `lib/failover.ts`, `lib/router.ts`, `lib/failover-ledger.ts` |
| Health page | `app/(app)/health/page.tsx`, `lib/useHealth.ts`, `app/api/health/route.ts` |
| Chat screen, sending, saving chats | `components/ChatEngine.tsx`, `components/MessageView.tsx`, `lib/threads.ts`, `lib/history.ts` |
| Sidebar, page layout | `components/AppShell.tsx` |
| Colours, animation | `app/globals.css`, `app/perf.css` |
| Settings, env vars in the app | `app/(app)/settings/`, `lib/settings.ts`, `app/api/settings/` |
| Login, security, limits | `lib/auth.ts`, `lib/security.ts`, `lib/guard.ts`, `lib/safe-fetch.ts` |
| Connectors / MCP / OAuth | `lib/connectors/`, `lib/mcp.ts`, `app/api/mcp/`, `app/api/oauth/`, `components/ConnectorsDrawer.tsx` |
| Web search, page reading | `lib/research/`, `lib/tools/web.ts` |
| Memory, whiteboard, knowledge | `lib/memory.ts`, `lib/board.ts`, `lib/rag/` |
| Notifications, Coding Sessions, Browser Agent | `components/Notifications.tsx`, `lib/notify.ts`, `lib/codesessions.ts`, `lib/research/browse.ts`, `app/(app)/` |
| Phone tasks, terminal app | `lib/tasks/`, `lib/runner/`, `app/api/runner/`, `app/api/cli/`, `runner/` |
| Voice, images | `lib/voice.ts`, `lib/image.ts`, `lib/files.ts`, `app/api/transcribe/` |
| Tests | `tests/<area>.test.ts`, `e2e/*.py` (how to run: `claude/AUTONOMOUS.md`) |

## Every file (written by `claude/tools/map.py`)
<!-- FILES:START -->

**app/(app)/agents**
- `app/(app)/agents/page.tsx` 155: has AgentsPage

**app/(app)/browser**
- `app/(app)/browser/page.tsx` 66: has BrowserPage

**app/(app)/health**
- `app/(app)/health/page.tsx` 296: has HealthPage

**app/(app)/history**
- `app/(app)/history/page.tsx` 111: has HistoryPage

**app/(app)/knowledge**
- `app/(app)/knowledge/page.tsx` 90: has KnowledgePage

**app/(app)**
- `app/(app)/layout.tsx` 11: has AppLayout

**app/(app)/notifications**
- `app/(app)/notifications/page.tsx` 65: has NotificationsPage

**app/(app)**
- `app/(app)/page.tsx` 5: has Page

**app/(app)/sessions**
- `app/(app)/sessions/page.tsx` 112: has SessionsPage

**app/(app)/settings/[section]**
- `app/(app)/settings/[section]/page.tsx` 295: has SettingsSectionPage

**app/(app)/settings/commands**
- `app/(app)/settings/commands/page.tsx` 135: has CommandsPage

**app/(app)/settings/custom-agents**
- `app/(app)/settings/custom-agents/page.tsx` 172: has CustomAgentsPage

**app/(app)/settings/env**
- `app/(app)/settings/env/page.tsx` 351: has EnvPage

**app/(app)/settings**
- `app/(app)/settings/page.tsx` 106: has SettingsHub

**app/(app)/settings/self-modifier**
- `app/(app)/settings/self-modifier/page.tsx` 215: has SelfModifierPage

**app/(app)/tasks**
- `app/(app)/tasks/page.tsx` 73: Dismissing only hides a finished task on this device; the server keeps the record.

**app/(app)/whiteboard**
- `app/(app)/whiteboard/page.tsx` 156: has WhiteboardPage

**app/api/auth**
- `app/api/auth/route.ts` 40: has runtime, GET, POST, DELETE

**app/api/browse**
- `app/api/browse/route.ts` 13: has dynamic, POST

**app/api/chat**
- `app/api/chat/route.ts` 243: has runtime, maxDuration, POST

**app/api/cli**
- `app/api/cli/route.ts` 16: Edith Code terminal endpoint. Its own token (EDITH_CLI_TOKEN), not the app login.

**app/api/embed**
- `app/api/embed/route.ts` 74: has runtime, dynamic, maxDuration, POST

**app/api/env**
- `app/api/env/route.ts` 103: Names Vercel or the runtime own: changing them would break the deployment.

**app/api/health/local**
- `app/api/health/local/route.ts` 33: has runtime, dynamic, GET

**app/api/health/models**
- `app/api/health/models/route.ts` 110: has runtime, maxDuration, ModelState, GET, POST

**app/api/health**
- `app/api/health/route.ts` 138: has runtime, maxDuration, GET

**app/api/knowledge/read**
- `app/api/knowledge/read/route.ts` 21: Reads one public web page for the Knowledge library (same safe reader as the chat tool; ne

**app/api/mcp**
- `app/api/mcp/route.ts` 55: Never returns the address itself (it may contain a key): only the host.

**app/api/oauth/google/callback**
- `app/api/oauth/google/callback/route.ts` 60: has runtime, maxDuration, GET

**app/api/oauth/google/start**
- `app/api/oauth/google/start/route.ts` 27: has runtime, POST

**app/api/runner/approvals/[id]**
- `app/api/runner/approvals/[id]/route.ts` 12: has dynamic, POST

**app/api/runner/callback**
- `app/api/runner/callback/route.ts` 9: No login here on purpose: the phone runner calls this, and every request must carry a vali

**app/api/runner/device**
- `app/api/runner/device/route.ts` 11: has dynamic, GET

**app/api/runner/pair**
- `app/api/runner/pair/route.ts` 18: has runtime, POST

**app/api/runner/tasks/[id]/cancel**
- `app/api/runner/tasks/[id]/cancel/route.ts` 11: has dynamic, POST

**app/api/runner/tasks/[id]**
- `app/api/runner/tasks/[id]/route.ts` 11: has dynamic, GET

**app/api/runner/tasks**
- `app/api/runner/tasks/route.ts` 19: has dynamic, GET, POST

**app/api/selfmod**
- `app/api/selfmod/route.ts` 148: has runtime, maxDuration, GET, POST, DELETE

**app/api/settings**
- `app/api/settings/route.ts` 81: has runtime, maxDuration, GET, POST

**app/api/storage**
- `app/api/storage/route.ts` 73: has runtime, maxDuration, GET, PUT, DELETE

**app/api/summarize**
- `app/api/summarize/route.ts` 31: has dynamic, maxDuration, POST

**app/api/transcribe**
- `app/api/transcribe/route.ts` 85: Speech to text: Groq Whisper first (free, 99 languages), Gemini audio understanding as fal

**app**
- `app/globals.css` 356: ---------- EDITH design system ----------

**app/icons/[name]**
- `app/icons/[name]/route.ts` 27: has runtime, GET

**app**
- `app/layout.tsx` 51: has metadata, viewport, RootLayout
- `app/manifest.ts` 27: has manifest
- `app/perf.css` 20: Performance layer (loaded after globals.css). Android Chrome paints much faster without th

**app/privacy**
- `app/privacy/page.tsx` 65: has metadata, PrivacyPage

**app/styles**
- `app/styles/polish.css` 44: The 2026-12 redesign layer: depth, motion and the agent team. Base tokens live in globals.

**app/terms**
- `app/terms/page.tsx` 47: has metadata, TermsPage

**claude/tools**
- `claude/tools/check_claude.py` 34: Self-check of the claude folder. Run from the repo root: python3 claude/tools/check_claude
- `claude/tools/map.py` 43: Writes the file list in claude/MAP.md: one line per code file (path, lines, what it does).
- `claude/tools/refresh.py` 69: Regenerates the AUTO FACTS block of claude/BLUEPRINT.md from the repo (names and counts on
- `claude/tools/screenshot.py` 23: Phone-size screenshots of a local build, saved to /tmp/shot-*.png. Start the app first:

**components**
- `components/AgentTraceAccordion.tsx` 82: has ToolPartLike, toolNameOf, AgentTraceAccordion
- `components/AppProviders.tsx` 219: has AppProviders
- `components/AppShell.tsx` 362: has NavButton, AppShell, PageScroll
- `components/ApprovalModal.tsx` 124: has ApprovalModal
- `components/ChatEngine.tsx` 636: has ChatEngine
- `components/ChatScreen.tsx` 225: has ChatScreen
- `components/Collapse.tsx` 21: Smoothly animated open/close region (height animates through grid rows). Closed content is
- `components/Composer.tsx` 330: has AgentSheet
- `components/ConnectorsDrawer.tsx` 705: has ConnectorsDrawer
- `components/Icons.tsx` 87: has IconName, Icon
- `components/LocalBrainCard.tsx` 90: has LocalBrainCard
- `components/LoginScreen.tsx` 55: --------------------------------------------------------------------------
- `components/Logo.tsx` 10: The app emblem. Rendered from the same SVG as the favicon, so every place looks identical.
- `components/Markdown.tsx` 175: Small, safe markdown renderer (no HTML injection): code, headings, lists, tables, quotes, 
- `components/MessageView.tsx` 399: 
- `components/MultiFileWorkspace.tsx` 126: has buildPreviewDoc, MultiFileWorkspace
- `components/Notifications.tsx` 78: Notification center store and watcher (T24). Notes stay on this device. Device pop-ups onl
- `components/PhoneTaskCard.tsx` 72: has PhoneTaskCard
- `components/PwaRegister.tsx` 28: Registers the service worker (installable app) and keeps the Android install prompt for Se
- `components/SessionPanel.tsx` 73: Control panel of one coding session (claude/PLAN.md): result, steps and controls in one pl
- `components/SettingsUI.tsx` 111: has Section, Row, Toggle, Seg, TextField
- `components/Sheet.tsx` 29: Bottom sheet used by the editors in Settings. Escape or tapping outside closes it.
- `components/StorageBanner.tsx` 52: has useStorageStatus, StoragePill, StorageBanner
- `components/StudyCards.tsx` 302: has QuizQuestion, QuizData, DeckData, QuizCard, FlashcardDeck
- `components/TeamCard.tsx` 27: has TeamCard
- `components/ToolCards.tsx` 58: The agent's plan for a multi-step job. It is sent again with fresh statuses as the work mo
- `components/ToolPermissions.tsx` 226: Set or clear one key. An empty value removes the key so the tool follows its connector aga
- `components/appContext.tsx` 132: --------------------------------------------------------------------------

**e2e**
- `e2e/appearance.py` 23: E2E: Appearance switches: Glass look and High contrast set the page flags, survive reload.
- `e2e/connectors.py` 58: E2E: Connectors Mode. @ picker, mention in the chat request, Zapier / Built-In mode switch
- `e2e/install.py` 14: E2E: Chrome reports no reason why the app cannot be installed. Run with a local server up:
- `e2e/knowledge.py` 57: E2E: Knowledge. Add a pasted document (keyword-only when no embedding key works, smart sea
- `e2e/live.py` 41: Uses the LIVE app like the owner does. EDITH_PASSWORD comes from the environment and is ne
- `e2e/local-brain.py` 51: E2E: Local Brain card on /health. Off = no check made; On = status + model list; chat requ
- `e2e/memory-save.py` 40: E2E: saveMemoryFact is run by the browser: it saves, reads back, and only then sends the r
- `e2e/provider-switch.py` 31: E2E: every provider row on /health has an on/off switch; switching one off shows 'Switched
- `e2e/smoke.py` 73: E2E smoke test (Playwright, python). Run: APP_PASSWORD=<pw> npx next start -p 3100 &  then
- `e2e/tasks-badge.py` 41: E2E: the sidebar counts phone tasks waiting for approval, and a running task says the app 

**(root)**
- `eslint.config.mjs` 17: 

**lib**
- `lib/agents.ts` 236: utility = calculator, clock, to-do, clipboard, notices. files = files inside attached zips
- `lib/api.ts` 28: has ApiResult, apiRequest
- `lib/archive.ts` 227: Safe zip extraction. Nothing is ever written to a disk: files are decoded in memory and on
- `lib/auth.ts` 119: has safeEqual, passwordConfigured, verifyPassword, sessionToken, signValue
- `lib/board.ts` 23: The whiteboard is one plain-text note the user and the agents both edit. Shared by the ser
- `lib/calc.ts` 111: A small safe calculator. No eval: the input is tokenised and evaluated by a recursive-desc
- `lib/capabilities.ts` 51: What is really connected right now, read from the server environment (never from the model
- `lib/catalog.ts` 130: has CatalogStatus, Catalog, loadCatalog, catalogHas, kickCatalogRefresh

**lib/cli**
- `lib/cli/server.ts` 57: T31: the server side of the Edith Code terminal. The server only DECLARES tools (no execut

**lib**
- `lib/codesessions.ts` 109: Coding Sessions (T23): a session is a chat with a goal. Everything shown is read from that
- `lib/commands.ts` 157: has ChatCommand, resolveModel, recognizeAgent, resolveAgent, parseCommand

**lib/connectors**
- `lib/connectors/modes.ts` 57: Connectors Mode (D1, D2, D4): the two mode switches, the per-connection on/off list and th
- `lib/connectors/permissions.ts` 50: has normalizePermission, strictest, resolvePermissions
- `lib/connectors/registry.ts` 340: has Category, ConnectMethod, ToolRisk, EnvField, ToolDef

**lib**
- `lib/cooldown-sync.ts` 42: T10: model cooldowns shared between serverless instances through durable storage. Memory s
- `lib/custom.ts` 249: ---------------------------------- keys ----------------------------------
- `lib/drive.ts` 317: has DriveErrorCode, DriveError, driveConfigured, assertKey, HealthInfo

**lib/durable**
- `lib/durable/store.ts` 311: Durable key-value storage adapter (T09). The rest of the app talks to `DurableStore`, neve

**lib**
- `lib/failover-errors.ts` 118: Error kinds and classification for model failover (split out of failover.ts, T05).
- `lib/failover-ledger.ts` 119: The in-memory cooldown and rate ledger for model failover (split out of failover.ts, T05).
- `lib/failover.ts` 565: The error and ledger parts live in their own files; everything is still exported from here
- `lib/files.ts` 143: has AttachKind, Attachment, MAX_PDF_BYTES, MAX_TEXT_CHARS, ACCEPT
- `lib/guard.ts` 34: has guardText
- `lib/history.ts` 102: has HistoryOptions, prepareHistory, estimateTokens, historyChars
- `lib/http.ts` 31: has json, errMsg, requestOrigin, appOrigin
- `lib/image.ts` 193: has Aspect, ImageProviderInfo, ImageOk, ImageFail, Provider
- `lib/localbrain.ts` 24: Local Brain (D9): your own computer (for example Ollama) as the first model, with cloud mo
- `lib/logo.ts` 34: EDITH emblem: an open aperture ring with an indicator dot and a glowing core. One SVG stri
- `lib/markers.ts` 32: Marker text parts (file chips and reply quotes). Plain module: safe on server and client.
- `lib/mcp.ts` 319: has McpServerCfg, McpToolInfo, McpError, listMcpServers, parseSse
- `lib/mcpNames.ts` 7: Names shared by the server (lib/mcp.ts) and the browser (connector screen). No Node-only i
- `lib/memory.ts` 179: has loadFacts, addFact, updateFact, deleteFact, MEMORY_KINDS
- `lib/models.ts` 116: has Provider, Tier, ReasoningKind, ModelDef, MODELS
- `lib/notify.ts` 38: Notification center logic (T24): pure functions, stored on this device by components/Notif
- `lib/office.ts` 146: Text extraction for Word, Excel and PowerPoint files (the zipped XML formats). No dependen
- `lib/orchestrator.ts` 114: has PlanInput, AgentPlan, planAgent, instantiateAgent
- `lib/personas.ts` 22: has PERSONAS, normalizePersona, getPersonaOverlay
- `lib/playbooks.ts` 18: Working method built into each agent. Condensed from obra/superpowers (MIT) and vercel-lab
- `lib/png.ts` 140: Tiny dependency-free PNG encoder + procedural app icon (no binary files in the repo).
- `lib/profile.ts` 69: Master user profile + learned answer-style preferences. Pure helpers (client and server).

**lib/rag**
- `lib/rag/chunk.ts` 30: Splits text into overlapping chunks that follow paragraph breaks (about `size` characters)
- `lib/rag/prompt.ts` 29: Server side: only well-formed passages from the browser, small and few.
- `lib/rag/rank.ts` 90: Hybrid retrieval, no libraries: BM25 keyword ranking + cosine similarity on embeddings, fu
- `lib/rag/store.ts` 106: Your documents, kept on your device (and in your Google Drive backup like everything else)

**lib/research**
- `lib/research/browse.ts` 65: Browser Agent (T37), read-only: open a public page, return its text, links and tables. It 
- `lib/research/reader.ts` 73: T36: PAGE READING (not search). Jina Reader first (clean text), then a direct fetch. Never
- `lib/research/search.ts` 148: T36: web SEARCH is its own thing (page READING lives in reader.ts). Several providers behi

**lib**
- `lib/restore.ts` 50: T25: restore a file made by "Export". Nothing on this device is ever overwritten: a chat t
- `lib/router.ts` 93: Words that clearly ask for a different job than "save this about me".

**lib/runner**
- `lib/runner/protocol.ts` 160: Cloud side of the phone-runner protocol (T27). Signing must match runner/src/util.mjs byte

**lib**
- `lib/safe-fetch.ts` 139: has SafeFetchOptions, SafeFetchResult, UnsafeUrlError, assertPublicUrl, resolveRedirect

**lib/sdk**
- `lib/sdk/delegate-host.ts` 29: Server-side host for the Delegate tool: runs a specialist as a plain, tool-less text consu
- `lib/sdk/delegate.ts` 50: The Delegate tool (T40, old plan Phase 5 "Lead delegates to specialists"). The Lead Orches
- `lib/sdk/flow.ts` 219: Small typed workflow engine (T40): the patterns of LangGraph, Mastra and Google ADK, with 
- `lib/sdk/guard.ts` 81: Guardrails, handoff limits and permission hooks (T40): the patterns of the OpenAI Agents S
- `lib/sdk/pyworker.ts` 67: External Python worker bridge (T40): Pydantic AI, smolagents and CrewAI are Python package
- `lib/sdk/registry.ts` 83: The 11 SDKs of the Hybrid SDK architecture (T40): what each one is, its license as checked
- `lib/sdk/structured.ts` 52: Schema-validated output with retries (T40): the Pydantic AI pattern, with Zod. The caller 
- `lib/sdk/team.ts` 57: Teamwork between agents. The Lead picks up to four specialists. "parallel": each works on 

**lib**
- `lib/security.ts` 197: Files the AI agent may never modify or delete (auth, secrets handling, CI, OAuth).
- `lib/selfmod.ts` 91: has RepoSource, PinnedRepo, pinnedRepo, SelfModGithubCfg, selfModGithubConfig
- `lib/settings.ts` 158: has ThemePref, AccentPref, Settings, DEFAULT_SETTINGS, SETTINGS_KEY
- `lib/shared-throttle.ts` 38: T13: failed logins counted across all instances. Falls back to the in-memory limit in lib/
- `lib/skills.ts` 38: Agent that handles this command.
- `lib/skillstore.ts` 115: T41: file-based skills. `skills/<name>.md` in the repo is the source; the Cloudflare Worke
- `lib/storage.ts` 482: has StorageMode, FailureReason, StorageStatus, SaveResult, LoadResult
- `lib/summary-client.ts` 24: Saves a summary as a "Chat summary" memory fact when the owner leaves a chat.
- `lib/summary.ts` 11: Automatic chat summaries (T39). Off unless switched on in Settings: each one costs a littl

**lib/tasks**
- `lib/tasks/api.ts` 115: The logic behind the app/api/runner routes (T29), kept free of Next.js so it can be tested
- `lib/tasks/flow.ts` 136: The task flow (T21 + T29 logic, no HTTP in here): owner decisions, dispatch to the runner,
- `lib/tasks/model.ts` 73: Task model and state machine (T21). One place defines which state can follow which, so a l
- `lib/tasks/pairing.ts` 49: The phone pairs itself (`edith pair`): its secrets are stored encrypted in durable storage
- `lib/tasks/store.ts` 168: Durable task store (T21) on top of DurableStore. Layout (all keys are plain text, values J

**lib**
- `lib/threads.ts` 77: has ThreadMeta, THREAD_INDEX_KEY, threadKey, newId, compactForSave

**lib/tools**
- `lib/tools/board.ts` 37: has makeBoardTools
- `lib/tools/core.ts` 22: No execute on purpose: the server cannot write to the user's storage. The browser saves th
- `lib/tools/files.ts` 174: has collectFiles, globToRegExp, makeFileTools
- `lib/tools/github.ts` 487: has GhCfg, ghConfig, makeRepoTools, getGitHubMe, getGitHubTeams
- `lib/tools/image.ts` 19: has generateImageTool
- `lib/tools/index.ts` 196: has Toolset, buildToolsFor
- `lib/tools/phone.ts` 26: T30: chat tools for the phone. They only file a request and read results; running needs th
- `lib/tools/selfmod.ts` 20: has SELF_MOD_TOOLS
- `lib/tools/skills.ts` 12: has findSkillsTool
- `lib/tools/study.ts` 33: has makeQuiz, makeFlashcards
- `lib/tools/utility.ts` 71: has cleanZone, makeUtilityTools
- `lib/tools/vercel.ts` 47: has makeVercelTools, checkVercelDeployment, triggerRedeploy
- `lib/tools/web.ts` 41: has webSearch, readWebPage
- `lib/tools/webhook.ts` 34: has callWebhookConnector

**lib**
- `lib/types.ts` 40: Category: preference, profile, project, decision, summary, working (temporary) or other.
- `lib/useHealth.ts` 122: has ModelState, ModelStatus, HealthData, ServiceCheck, useModelHealth
- `lib/vercel.ts` 178: has VercelCfg, vercelConfig, listEnvNames, upsertEnvVars, RedeployResult
- `lib/voice.ts` 336: has VoiceOptions, useVoice, SpeakHandlers, speechSupported, cleanForSpeech

**(root)**
- `next.config.ts` 20: 
- `postcss.config.mjs` 7: 

**public**
- `public/sw.js` 45: EDITH service worker: installable app shell, never caches API calls or pages with data.

**runner**
- `runner/bootstrap.sh` 35: One-time setup on the phone (T33). Creates private settings and the `edith` command. Print

**runner/cli**
- `runner/cli/agent.mjs` 141: Edith Code: the tool side (T32, T34). Runs on the phone only. Every change and every comma
- `runner/cli/edith.mjs` 71: Edith Code in the terminal. Usage: edith code ["one question"]
- `runner/cli/pair.mjs` 34: One time: log in to EDITH with the app password and hand over this phone's secrets. The pa
- `runner/cli/phone.mjs` 40: `edith cli`: starts the tunnel and the runner together. The tunnel address is sent to EDIT
- `runner/cli/session.mjs` 30: Saved terminal session and the local git commands (/diff, /git). Nothing here talks to the

**runner/src**
- `runner/src/approval.mjs` 25: Approval check (T27). The runner enforces approval itself: a dispatch without a valid, une
- `runner/src/callbacks.mjs` 86: Signed progress/completion callbacks (T26/T27). Events are written to disk first and kept 
- `runner/src/jobs.mjs` 341: Durable job manager (T26): accept -> persist -> run outside the request -> persist output 
- `runner/src/main.mjs` 67: Starts the runner. Config comes from an owner-only env file (default ~/.edith-runner/env) 
- `runner/src/policy.mjs` 189: What a command may do (T26). Everything here is a HEURISTIC gate on the command text. It i
- `runner/src/redact.mjs` 21: Secret redaction for logs, callbacks and anything that leaves the runner. Patterns, not a 
- `runner/src/secrets.mjs` 38: Credential files and device identity (T27). Secrets live in an owner-only file, never in s
- `runner/src/server.mjs` 106: The runner's HTTP door (T26): loopback only, authenticated, small, strict. Never bind anyt
- `runner/src/supervisor.mjs` 102: EDITH runner supervisor (T28), in Node so process-group handling works on every shell (Ter
- `runner/src/util.mjs` 70: Small shared helpers for the runner: ids, constant-time compare, signatures, atomic writes

**runner**
- `runner/start.sh` 5: EDITH runner launcher (T28). The supervisor itself is src/supervisor.mjs (Node), so it wor

**workers/durable-kv**
- `workers/durable-kv/worker.mjs` 125: EDITH durable key-value Worker (T09). A tiny, narrow door in front of one Cloudflare D1 da

**workers/skills**
- `workers/skills/worker.mjs` 103: EDITH skills at the edge (Cloudflare Worker, free plan). Keeps a copy of the repo's skills
<!-- FILES:END -->
