# ARCHITECTURE of EDITH (read the part you need, not the whole file)

Private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Next.js 16 App Router, React 19, TypeScript, Tailwind 4, AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/groq`, `@ai-sdk/openai-compatible`, `@ai-sdk/react`), zod 4, fflate (zip). Single-password login (`APP_PASSWORD`, cookie session, `lib/auth.ts`). CI and Vercel use pnpm (`pnpm-lock.yaml` must match `package.json`).

## 1. How one chat message flows
1. Browser: `components/ChatEngine.tsx` (rendered by `components/AppProviders.tsx`) builds the request in `prepareSendMessagesRequest`: messages (slash commands expanded), agent, custom agent definition, saved model chains, thinking levels, memory, profile, whiteboard, permissions, cooldowns.
2. `app/api/chat/route.ts` `POST`: `requireAuth` -> validate body and custom agent -> choose the agent (`normalizeAgent`, or `routeIntent` in `lib/router.ts` when "auto") -> MCP discovery if the agent has MCP -> `planAgent` in `lib/orchestrator.ts` (tool groups -> `buildToolsFor` in `lib/tools/index.ts`, system prompt via `lib/capabilities.ts`, persona, profile, memory) -> `getChain` in `lib/failover.ts` (health ledger, quota cooldowns, first-token timeout) -> `createFailoverModel` -> `instantiateAgent` -> streamed response.
3. Tools return an approval request when risky; `components/ApprovalModal.tsx` shows Approve/Deny and nothing runs until the person decides.
4. `components/MessageView.tsx` renders the reply; finished chats are saved through `lib/storage.ts` (Drive first, IndexedDB fallback).

## 2. Where to edit for X (open only these files)
| Task | Files |
| --- | --- |
| Add or reorder a model or provider | lib/models.ts (single source of truth), lib/agents.ts (chains), lib/failover.ts (createNode per provider), lib/catalog.ts (live model lists), lib/connectors/registry.ts (key form) |
| Hybrid SDK bridges, workflows, guardrails, Delegate tool, which SDK is used and why | lib/sdk/registry.ts (decisions and licenses), lib/sdk/flow.ts, lib/sdk/guard.ts, lib/sdk/structured.ts, lib/sdk/delegate.ts + delegate-host.ts (wired in lib/orchestrator.ts and app/api/chat/route.ts), lib/sdk/pyworker.ts (contract: workers/python-agents/README.md); tests/sdk.test.ts |
| Durable database (shared state across instances), D1 | lib/durable/store.ts (`DurableStore`, `WorkerStore` preferred, `D1Store` alternative, `getDurableStore`); Worker in workers/durable-kv/ (deployed, README has ids and the contract); connector `durable_db` in lib/connectors/registry.ts; tests/durable.test.ts |
| Phone runner (runs approved commands on the owner's phone), policy, approvals, jobs, callbacks, supervisor | runner/src/*.mjs (README: runner/README.md), tests runner/test/*.test.mjs; cloud side: lib/runner/protocol.ts, lib/tasks/, app/api/runner/, app/api/cli (none tried with a phone) |
| Agent prompts, tools, thinking level | lib/agents.ts, lib/playbooks.ts (working method) |
| Team of agents (`askTeam`) | lib/orchestrator.ts (adds the tool in Auto mode), lib/sdk/delegate-host.ts, components/MessageView.tsx (team card); tests/team*.test.ts |
| Per-agent fallback order screen | app/(app)/agents/page.tsx (writes settings.chains); effectiveChain in lib/agents.ts |
| Your own agents | lib/custom.ts, app/(app)/settings/custom-agents/page.tsx; limited to CUSTOM_TOOLS (never GitHub/Vercel/Self-Modifier) |
| Slash commands (editable) | lib/commands.ts, lib/custom.ts (command defaults), app/(app)/settings/commands/page.tsx |
| New tool | new lib/tools/NAME.ts, register in lib/tools/index.ts (buildToolsFor) and the group name in lib/agents.ts |
| Zip, Word, Excel, PowerPoint attachments | lib/archive.ts, lib/files.ts, lib/tools/files.ts |
| Calculator, clock, to-do, clipboard, notices | lib/tools/utility.ts, lib/calc.ts, components/ToolCards.tsx |
| Whiteboard | lib/board.ts, lib/tools/board.ts, app/(app)/whiteboard/page.tsx |
| MCP servers and per-tool permissions | lib/mcp.ts, lib/mcpNames.ts, app/api/mcp/route.ts, components/ToolPermissions.tsx, lib/connectors/permissions.ts |
| Connectors (GitHub, Vercel, Drive, webhooks, keys) | lib/connectors/registry.ts, components/ConnectorsDrawer.tsx, app/api/settings/route.ts, lib/vercel.ts |
| Approve / Deny popup, tool trace | components/ApprovalModal.tsx, components/AgentTraceAccordion.tsx |
| Settings screens | app/(app)/settings/**, lib/settings.ts, components/SettingsUI.tsx |
| Storage, Drive sync, Google OAuth | lib/storage.ts, lib/drive.ts, app/api/storage/route.ts, app/api/oauth/google/* |
| Memory, profile (verified save, categories, relevant retrieval) | lib/memory.ts, lib/profile.ts, lib/tools/core.ts (`saveMemoryFact` runs in the browser: components/ChatEngine.tsx `onToolCall`) |
| Voice and transcription | lib/voice.ts, app/api/transcribe/route.ts |
| Image generation | lib/image.ts, lib/tools/image.ts |
| Quizzes and flashcards | lib/tools/study.ts, components/StudyCards.tsx |
| Model health screen | app/(app)/health/page.tsx, app/api/health/*, lib/useHealth.ts, ledger in lib/failover-ledger.ts |
| Self-Modifier (edits this repo, pinned) | lib/selfmod.ts, lib/tools/selfmod.ts, app/api/selfmod/route.ts, app/(app)/settings/self-modifier/page.tsx |
| Security rules, protected files, SSRF | lib/security.ts; outgoing calls: lib/safe-fetch.ts (`safeFetch`, `assertPublicUrl`) |
| Connectors Mode (`@`, Built-In/Zapier modes, per-connection switch) | lib/connectors/modes.ts, lib/tools/index.ts (`buildToolsFor`), components/Composer.tsx (`@` menu), components/ConnectorsDrawer.tsx |
| Local Brain | lib/localbrain.ts, lib/failover.ts (`createLocalNode`), components/LocalBrainCard.tsx, app/api/health/local/route.ts |
| Web search and page reading | lib/research/search.ts, lib/research/reader.ts, lib/tools/web.ts |
| Error classes, provider policy | lib/failover-errors.ts (`classifyModelError`: quota, auth, model, overloaded, network, timeout, billing, invalid) |
| Skills (file-based, edge filtering) | skills/*.md, lib/skillstore.ts, lib/tools/skills.ts, workers/skills/ (Cloudflare Worker) |
| Knowledge / RAG (documents, embeddings, search) | lib/rag/*.ts, app/api/embed, app/api/knowledge/read, app/(app)/knowledge/page.tsx; retrieval runs in the browser (`retrieve` in lib/rag/store.ts, called from components/AppProviders.tsx) |
| Tests | tests/*.test.ts (`pnpm test`), e2e/*.py (Playwright, chat reply faked) |
| Look and feel | app/globals.css (tokens and classes), components/Icons.tsx, components/Logo.tsx, PageScroll in components/AppShell.tsx |
| PWA | app/manifest.ts, public/sw.js, components/PwaRegister.tsx, lib/png.ts, lib/logo.ts, app/icons/[name]/route.ts |
| Chat screen, sending, saving chats | `components/ChatEngine.tsx`, `components/MessageView.tsx`, `lib/threads.ts`, `lib/history.ts` |
| Sidebar, page layout | `components/AppShell.tsx` |
| Notifications, Coding Sessions, Browser Agent | `components/Notifications.tsx`, `lib/notify.ts`, `lib/codesessions.ts`, `lib/research/browse.ts`, `app/(app)/` |
| Phone tasks, terminal app | `lib/tasks/`, `lib/runner/`, `app/api/runner/`, `app/api/cli/`, `runner/` |

## 3. Providers and models
Groq, Google AI Studio (Gemini/Gemma), Mistral, SambaNova, NVIDIA NIM, DeepSeek, Kilo Gateway, OpenRouter, Experiential Labs, and Local Brain (your own computer, `local:` models built on the fly in `lib/failover.ts` `createLocalNode`). Each provider can be switched off (`settings.disabledProviders`, enforced in `getChain`). Each has an env key (`PROVIDER_ENV` in `lib/models.ts`). A model without a key, or no longer in the provider's live list (`lib/catalog.ts`), is skipped automatically. DeepSeek is pay-as-you-go so it sits after the free models in every chain. Experiential Labs needs `EXPERIMENTAL_LAB_API_KEY`, `EXPERIMENTAL_LAB_BASE_URL` (OpenAI-compatible) and `EXPERIMENTAL_LAB_MODEL`.

## 4. Data and storage
Browser keeps settings (`hya:settings`), cooldowns, profile, whiteboard and the unsent draft in localStorage; chats, memory facts and settings also sync to Google Drive (`drive.file` scope) through `lib/storage.ts` with an IndexedDB fallback. Storage keys: `prefs/settings`, `prefs/permissions`, `chat/ID`, `memory/facts`, `board/whiteboard`. Server env (Vercel): `APP_PASSWORD`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `SAMBANOVA_API_KEY`, `DEEPSEEK_API_KEY`, `KILO_API_KEY`, `VERCEL_TOKEN` (+ `VERCEL_TEAM_ID`), `GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN`, `GITHUB_TOKEN/REPO/BRANCH`, `SELFMOD_GITHUB_TOKEN/BRANCH`, `SELFMOD_VERCEL_TOKEN`, `TAVILY_API_KEY`. More in `.env.example`.

## 5. Design system (app/globals.css)
- Look (v19, "aperture"): graphite surfaces, one signal-amber accent (`data-accent='signal'`, default; older `indigo`/`amber` saved values are mapped to it in `sanitizeSettings` and the boot script), bundled fonts (Bricolage Grotesque for display and headings, Geist for text, Geist Mono for code) imported in `app/layout.tsx` from `@fontsource-variable/*`. No external font requests.
- Tokens: `--bg --bg-2 --surface --surface-2 --surface-3 --line --line-strong --ink --muted --accent --accent-2 --accent-text --on-accent --glow`. Radii: controls 11, cards 16, bubbles 20. Use `.display` for display type.
- Layout: from 1024px a persistent sidebar (`.sidebar`, `NavPanel` in `components/AppShell.tsx`); below that the same `NavPanel` opens as a drawer. Chat home: hero mark + greeting + `.starter-grid`.
- Emblem: `lib/logo.ts` (SVG) and `lib/png.ts` (PNG icons) draw the same open-aperture mark; bump the `?v=` on icon URLs when it changes.

## What is built
- **Chat and agents:** automatic agent choice, a team (`askTeam`), custom agents, slash commands, `@` connector picker, live preview with full screen, quizzes, images, voice in and out.
- **Models:** free providers with automatic fallback, an on/off switch per provider, cooldowns shared between instances through D1, Local Brain (Ollama on the owner's computer). Never a paid fallback.
- **Connectors:** built-in and Zapier modes, per-connection switch and Always/Ask/Blocked permission, MCP servers, webhooks; enforced on the server.
- **Memory and knowledge:** facts saved only after read-back, categories, relevant retrieval, opt-in chat summaries, whiteboard, document search (RAG) with citations.
- **Research:** Tavily, SearXNG, Wikipedia; Jina Reader then direct read. All outgoing URLs pass `lib/safe-fetch.ts`.
- **Phone tasks:** approval card (says it runs on the phone), Approve/Deny/Cancel, waiting count in the sidebar, times and steps, copy result, dismiss, retry (asks again), open chat, at most 10 open, re-pair message. Tasks are stored with an event timeline and idempotency keys and survive a server restart.
- **Phone runner and Edith Code:** signed expiring approvals, hard command blocks, job queue with caps and recovery, pairing, `/api/cli` with server-enforced Plan mode; `edith status` and `edith tasks` on the phone; terminal commands `/mode /status /git /diff /tasks /resume /clear /exit`. Not yet run on a real phone.
- **Coding Sessions:** goal-based chats with plan steps, files, commits, result preview, report, patch for new projects, search and stage filter, session count in the sidebar.
- **Browser Agent:** reads public pages (text, links, tables, find). It never clicks, types, signs in or buys.
- **Other:** in-app notifications (no server push), versioned export and safe restore (never overwrites), installable app, light and high-contrast themes.
- **Quality:** unit and runner tests, browser tests, lint, type check and build in CI; shared login limit; release check in `claude/RELEASE.md`.

## Product decisions
- All model providers stay, each with a switch; unknown pricing means disabled; no paid model is ever added automatically.
- Durable storage is Cloudflare D1 through the `edith-durable` Worker (free plan limits apply: never call it unlimited).
- The look is the "aperture" design with glass layers on top.
- SDKs: ideas from several frameworks are built natively in `lib/sdk/`; reasons and licences are in `lib/sdk/registry.ts`. Claude Agent SDK is not used (commercial terms).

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
- `claude/tools/map.py` 43: Writes the file list in claude/ARCHITECTURE.md: one line per code file (path, lines, what 
- `claude/tools/refresh.py` 69: Regenerates the AUTO FACTS block of claude/ARCHITECTURE.md from the repo (names and counts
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
- `components/SessionPanel.tsx` 73: Control panel of one coding session: result, steps and controls in one place.
- `components/SettingsUI.tsx` 111: has Section, Row, Toggle, Seg, TextField
- `components/Sheet.tsx` 29: Bottom sheet used by the editors in Settings. Escape or tapping outside closes it.
- `components/StorageBanner.tsx` 52: has useStorageStatus, StoragePill, StorageBanner
- `components/StudyCards.tsx` 302: has QuizQuestion, QuizData, DeckData, QuizCard, FlashcardDeck
- `components/TeamCard.tsx` 27: has TeamCard
- `components/ToolCards.tsx` 59: The agent's plan for a multi-step job. It is sent again with fresh statuses as the work mo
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
- `runner/bootstrap.sh` 36: One-time setup on the phone (T33). Creates private settings and the `edith` command. Print

**runner/cli**
- `runner/cli/agent.mjs` 141: Edith Code: the tool side (T32, T34). Runs on the phone only. Every change and every comma
- `runner/cli/edith.mjs` 71: Edith Code in the terminal. Usage: edith code ["one question"]
- `runner/cli/local.mjs` 26: `edith status` and `edith tasks`: what the runner on this phone is doing. Reads local file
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

## Automatic facts (`python3 claude/tools/refresh.py`)

<!-- AUTO:START (written by claude/tools/refresh.py, do not edit by hand) -->
Generated: 2027-01-01 09:01 UTC | branch `main` | HEAD `0cd78c2` feat: limit open phone tasks; say what to do when no model answers

Tracked files: 318 | code files: 244 | code lines: 24567

Top-level folders (tracked files): `lib` 95, `app` 60, `tests` 33, `runner` 31, `components` 29, `claude` 23, `skills` 13, `(root)` 12, `e2e` 10, `workers` 8, `.github` 2, `public` 2

Sidebar pages: Chat (`/`), History (`/history`), Notifications (`/notifications`), Agents (`/agents`), Coding Sessions (`/sessions`), Phone tasks (`/tasks`), Whiteboard (`/whiteboard`), Knowledge (`/knowledge`), Health (`/health`), Settings (`/settings`)

API routes (25): `/api/auth`, `/api/browse`, `/api/chat`, `/api/cli`, `/api/embed`, `/api/env`, `/api/health`, `/api/health/local`, `/api/health/models`, `/api/knowledge/read`, `/api/mcp`, `/api/oauth/google/callback`, `/api/oauth/google/start`, `/api/runner/approvals/[id]`, `/api/runner/callback`, `/api/runner/device`, `/api/runner/pair`, `/api/runner/tasks`, `/api/runner/tasks/[id]`, `/api/runner/tasks/[id]/cancel`, `/api/selfmod`, `/api/settings`, `/api/storage`, `/api/summarize`, `/api/transcribe`

Unit tests (`pnpm test`): `agent-steps.test.ts`, `browse.test.ts`, `build-requests.test.ts`, `cli-api.test.ts`, `codesessions.test.ts`, `connectors.test.ts`, `durable.test.ts`, `image.test.ts`, `local-brain.test.ts`, `mcp-transport.test.ts`, `memory-verified.test.ts`, `notify.test.ts`, `patch.test.ts`, `provider-policy.test.ts`, `rag.test.ts`, `research.test.ts`, `restore.test.ts`, `route-auth.test.ts`, `runner-api.test.ts`, `runner-e2e.test.ts`, `runner-protocol.test.ts`, `safe-fetch.test.ts`, `sdk.test.ts`, `shared-state.test.ts`, `skills.test.ts`, `summary.test.ts`, `task-limit.test.ts`, `task-retry.test.ts`, `tasks.test.ts`, `team-route.test.ts`, `team.test.ts`, `think-limit.test.ts`, `tool-loop.test.ts`

Browser tests (`e2e/`): `appearance.py`, `connectors.py`, `install.py`, `knowledge.py`, `live.py`, `local-brain.py`, `memory-save.py`, `provider-switch.py`, `smoke.py`, `tasks-badge.py`

Biggest code files (lines): `components/ConnectorsDrawer.tsx` 705, `components/ChatEngine.tsx` 636, `lib/failover.ts` 565, `lib/tools/github.ts` 487, `lib/storage.ts` 482, `components/MessageView.tsx` 399, `components/AppShell.tsx` 362, `app/globals.css` 356

Environment variable NAMES the code reads (values live in Vercel, never here): `AGENT_PRIMARY_GEMINI`, `AGENT_PRIMARY_GROQ`, `APP_PASSWORD`, `APP_URL`, `CLI_BRIDGE_SECRET`, `CLI_BRIDGE_URL`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `DEEPSEEK_API_KEY`, `EDITH_KV_TOKEN`, `EDITH_KV_URL`, `EDITH_RUNNER_CALLBACK_SECRET`, `EXPERIMENTAL_LAB_API_KEY`, `EXPERIMENTAL_LAB_BASE_URL`, `GEMINI_API_KEY`, `GITHUB_BRANCH`, `GITHUB_REPO`, `GITHUB_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_DRIVE_FOLDER_NAME`, `GOOGLE_REFRESH_TOKEN`, `GROQ_API_KEY`, `HF_TOKEN`, `KILO_API_KEY`, `LOCAL_BRAIN_KEY`, `LOCAL_BRAIN_URL`, `MAKE_WEBHOOK_URL`, `MCP_ALLOW_PRIVATE_URLS`, `MISTRAL_API_KEY`, `N8N_WEBHOOK_URL`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `POLLINATIONS_TOKEN`, `SAMBANOVA_API_KEY`, `SEARXNG_URL`, `SELFMOD_GITHUB_BRANCH`, `SELFMOD_GITHUB_REPO`, `SELFMOD_GITHUB_TOKEN`, `SELFMOD_VERCEL_TEAM_ID`, `SELFMOD_VERCEL_TOKEN`, `SKILLS_WORKER_KEY`, `SKILLS_WORKER_URL`, `TAVILY_API_KEY`, `VERCEL_DEPLOYMENT_ID`, `VERCEL_DEPLOY_HOOK_URL`, `VERCEL_GIT_REPO_OWNER`, `VERCEL_GIT_REPO_SLUG`, `VERCEL_PROJECT_ID`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_TEAM_ID`, `VERCEL_TOKEN`, `ZAPIER_WEBHOOK_URL`
<!-- AUTO:END -->
