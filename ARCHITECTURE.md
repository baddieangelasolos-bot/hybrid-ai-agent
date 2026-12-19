# ARCHITECTURE (read this instead of the code)

Private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Next.js 16 App Router, React 19, TypeScript, Tailwind 4, AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/groq`, `@ai-sdk/openai-compatible`, `@ai-sdk/react`), zod 4, fflate (zip). Single-password login (`APP_PASSWORD`, cookie session, `lib/auth.ts`). CI and Vercel use pnpm (`pnpm-lock.yaml` must match `package.json`).

## 1. How one chat message flows
1. Browser: `components/AppProviders.tsx` (`ChatEngine`) builds the request in `prepareSendMessagesRequest`: messages (slash commands expanded), agent, custom agent definition, saved model chains, thinking levels, memory, profile, whiteboard, permissions, cooldowns.
2. `app/api/chat/route.ts` `POST`: `requireAuth` -> validate body and custom agent -> choose the agent (`normalizeAgent`, or `routeIntent` in `lib/router.ts` when "auto") -> MCP discovery if the agent has MCP -> `planAgent` in `lib/orchestrator.ts` (tool groups -> `buildToolsFor` in `lib/tools/index.ts`, system prompt via `lib/capabilities.ts`, persona, profile, memory) -> `getChain` in `lib/failover.ts` (health ledger, quota cooldowns, first-token timeout) -> `createFailoverModel` -> `instantiateAgent` -> streamed response.
3. Tools return an approval request when risky; `components/ApprovalModal.tsx` shows Approve/Deny and nothing runs until the person decides.
4. `components/MessageView.tsx` renders the reply; finished chats are saved through `lib/storage.ts` (Drive first, IndexedDB fallback).

## 2. Where to edit for X (open only these files)
| Task | Files |
| --- | --- |
| Add or reorder a model or provider | lib/models.ts (single source of truth), lib/agents.ts (chains), lib/failover.ts (createNode per provider), lib/catalog.ts (live model lists), lib/connectors/registry.ts (key form) |
| Agent prompts, tools, thinking level | lib/agents.ts |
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
| Memory, profile (verified save, categories, relevant retrieval) | lib/memory.ts, lib/profile.ts, lib/tools/core.ts (`saveMemoryFact` runs in the browser: components/AppProviders.tsx `onToolCall`) |
| Voice and transcription | lib/voice.ts, app/api/transcribe/route.ts |
| Image generation | lib/image.ts, lib/tools/image.ts |
| Quizzes and flashcards | lib/tools/study.ts, components/StudyCards.tsx |
| Model health screen | app/(app)/health/page.tsx, app/api/health/*, lib/useHealth.ts, ledger in lib/failover.ts |
| Self-Modifier (edits this repo, pinned) | lib/selfmod.ts, lib/tools/selfmod.ts, app/api/selfmod/route.ts, app/(app)/settings/self-modifier/page.tsx |
| Security rules, protected files, SSRF | lib/security.ts; outgoing calls: lib/safe-fetch.ts (`safeFetch`, `assertPublicUrl`) |
| Connectors Mode (`@`, Built-In/Zapier modes, per-connection switch) | lib/connectors/modes.ts, lib/tools/index.ts (`buildToolsFor`), components/Composer.tsx (`@` menu), components/ConnectorsDrawer.tsx |
| Local Brain | lib/localbrain.ts, lib/failover.ts (`createLocalNode`), components/LocalBrainCard.tsx, app/api/health/local/route.ts |
| Web search and page reading | lib/research/search.ts, lib/research/reader.ts, lib/tools/web.ts |
| Error classes, provider policy | lib/failover.ts (`classifyModelError`: quota, auth, model, overloaded, network, timeout, billing, invalid) |
| Skills (file-based, edge filtering) | skills/*.md, lib/skillstore.ts, lib/tools/skills.ts, workers/skills/ (Cloudflare Worker) |
| Knowledge / RAG (documents, embeddings, search) | lib/rag/*.ts, app/api/embed, app/api/knowledge/read, app/(app)/knowledge/page.tsx; retrieval runs in the browser (`retrieve` in lib/rag/store.ts, called from components/AppProviders.tsx) |
| Tests | tests/*.test.ts (`pnpm test`), e2e/*.py (Playwright, chat reply faked) |
| Look and feel | app/globals.css (tokens and classes), components/Icons.tsx, components/Logo.tsx, PageScroll in components/AppShell.tsx |
| PWA | app/manifest.ts, public/sw.js, components/PwaRegister.tsx, lib/png.ts, lib/logo.ts, app/icons/[name]/route.ts |

## 3. Providers and models
Groq, Google AI Studio (Gemini/Gemma), Mistral, SambaNova, NVIDIA NIM, DeepSeek, Kilo Gateway, OpenRouter, Experiential Labs, and Local Brain (your own computer, `local:` models built on the fly in `lib/failover.ts` `createLocalNode`). Each provider can be switched off (`settings.disabledProviders`, enforced in `getChain`). Each has an env key (`PROVIDER_ENV` in `lib/models.ts`). A model without a key, or no longer in the provider's live list (`lib/catalog.ts`), is skipped automatically. DeepSeek is pay-as-you-go so it sits after the free models in every chain. Experiential Labs needs `EXPERIMENTAL_LAB_API_KEY`, `EXPERIMENTAL_LAB_BASE_URL` (OpenAI-compatible) and `EXPERIMENTAL_LAB_MODEL`.

## 4. Data and storage
Browser keeps settings (`hya:settings`), cooldowns, profile, whiteboard and the unsent draft in localStorage; chats, memory facts and settings also sync to Google Drive (`drive.file` scope) through `lib/storage.ts` with an IndexedDB fallback. Storage keys: `prefs/settings`, `prefs/permissions`, `chat/ID`, `memory/facts`, `board/whiteboard`. Server env (Vercel): `APP_PASSWORD`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `SAMBANOVA_API_KEY`, `DEEPSEEK_API_KEY`, `KILO_API_KEY`, `VERCEL_TOKEN` (+ `VERCEL_TEAM_ID`), `GOOGLE_CLIENT_ID/SECRET/REFRESH_TOKEN`, `GITHUB_TOKEN/REPO/BRANCH`, `SELFMOD_GITHUB_TOKEN/BRANCH`, `SELFMOD_VERCEL_TOKEN`, `TAVILY_API_KEY`. More in `.env.example`.

## 5. Design system (app/globals.css)
- Look (v19, "aperture"): graphite surfaces, one signal-amber accent (`data-accent='signal'`, default; older `indigo`/`amber` saved values are mapped to it in `sanitizeSettings` and the boot script), bundled fonts (Bricolage Grotesque for display and headings, Geist for text, Geist Mono for code) imported in `app/layout.tsx` from `@fontsource-variable/*`. No external font requests.
- Tokens: `--bg --bg-2 --surface --surface-2 --surface-3 --line --line-strong --ink --muted --accent --accent-2 --accent-text --on-accent --glow`. Radii: controls 11, cards 16, bubbles 20. Use `.display` for display type.
- Layout: from 1024px a persistent sidebar (`.sidebar`, `NavPanel` in `components/AppShell.tsx`); below that the same `NavPanel` opens as a drawer. Chat home: hero mark + greeting + `.starter-grid`.
- Emblem: `lib/logo.ts` (SVG) and `lib/png.ts` (PNG icons) draw the same open-aperture mark; bump the `?v=` on icon URLs when it changes.

## 6. Known state (update at the end of each session)
- main = the state of `fef6476` + the two small tool commits (`2dd9f06`, last fully green build) + restored phases 2b-4 + free models from four more providers + the redesign. Done with forward commits; nothing was rewritten.
- The previous main (v3 task engine, taskbar, coding sessions, CLI bridge, research, RAG, Self-Modifier line) is kept on branch `archive/main-before-restore` (5319ea8). Port pieces from it only when the owner asks, one at a time.
- Tests live in the owner's zip (`workpack/tests/unit`, run with `npx tsx`): phase3 95, mcp 71, custom 70, selfmod 30, tools_github 31, router 28, voice 22.

- Upgrade plan: the owner's three plan files are merged into `TODO.md` (45 tasks, progress board at the top); originals in `docs/plans/`. Built and live by 2026-12-16: T01, T06, T07, T08, T08b, T12, T14-T17, T19 (models), T20, T36, T38, T39, T41 (built), T42 (see the "STATUS FOR THE NEXT CHAT" block in `TODO.md`).

## 7. File map (generated from the tree; size shown when 8K or more)
**app/**
- `. placeholder` - 
- `globals.css` (10K) - ---------- design tokens ----------
- `layout.tsx` - Runs before first paint so the saved theme never flashes.
- `manifest.ts` - manifest
- `perf.css` - Performance layer (loaded after globals.css). Android Chrome paints much faster with
**app/(app)/**
- `layout.tsx` - AppLayout
- `page.tsx` - Page
**app/(app)/agents/**
- `page.tsx` (9K) - AgentsPage
**app/(app)/health/**
- `page.tsx` (14K) - HealthPage
**app/(app)/history/**
- `page.tsx` - HistoryPage
**app/(app)/settings/**
- `page.tsx` - SettingsHub
**app/(app)/settings/[section]/**
- `page.tsx` (15K) - SettingsSectionPage
**app/(app)/settings/commands/**
- `page.tsx` (8K) - CommandsPage
**app/(app)/settings/custom-agents/**
- `page.tsx` (11K) - CustomAgentsPage
**app/(app)/settings/env/**
- `page.tsx` (17K) - Same rule as the server: names that look like secrets default to write-only.
**app/(app)/settings/self-modifier/**
- `page.tsx` (11K) - SelfModifierPage
**app/(app)/whiteboard/**
- `page.tsx` - WhiteboardPage
**app/api/**
- `. placeholder` - 
**app/api/auth/**
- `. placeholder` - 
- `route.ts` - runtime, GET, POST
**app/api/chat/**
- `. placeholder` - 
- `route.ts` (10K) - runtime, maxDuration, POST
**app/api/env/**
- `route.ts` - Names Vercel or the runtime own: changing them would break the deployment.
**app/api/health/**
- `route.ts` - runtime, maxDuration, GET
**app/api/health/models/**
- `route.ts` - Epoch ms when a cooldown ends.
**app/api/mcp/**
- `route.ts` - Never returns the address itself (it may contain a key): only the host.
**app/api/oauth/**
- `. placeholder` - 
**app/api/oauth/google/**
- `. placeholder` - 
**app/api/oauth/google/callback/**
- `. placeholder` - 
- `route.ts` - runtime, maxDuration, GET
**app/api/oauth/google/start/**
- `. placeholder` - 
- `route.ts` - runtime, POST
**app/api/selfmod/**
- `route.ts` - runtime, maxDuration, GET
**app/api/settings/**
- `. placeholder` - 
- `route.ts` - runtime, maxDuration, GET
**app/api/storage/**
- `. placeholder` - 
- `route.ts` - runtime, maxDuration, GET
**app/api/transcribe/**
- `route.ts` - Speech to text: Groq Whisper first (free, 99 languages), Gemini audio understanding 
**app/icons/[name]/**
- `route.ts` - Public on purpose: the browser fetches the manifest and icons before sign-in.
**app/privacy/**
- `page.tsx` - metadata, PrivacyPage
**app/terms/**
- `page.tsx` - metadata, TermsPage
**components/**
- `. placeholder` - 
- `AgentTraceAccordion.tsx` - ToolPartLike, toolNameOf, ApprovalCard
- `AppProviders.tsx` (40K) - AppCtx, useApp, RouteInfo
- `AppShell.tsx` (12K) - Hamburger at the left of every header. Opens the navigation drawer.
- `ApprovalModal.tsx` - ApprovalModal
- `ChatScreen.tsx` (10K) - ChatScreen
- `Composer.tsx` (13K) - Keep the keyboard open and the layout still when a composer button is pressed.
- `ConnectorsDrawer.tsx` (31K) - ConnectorsDrawer
- `Icons.tsx` - IconName, Icon
- `Logo.tsx` - The app emblem. Rendered from the same SVG as the favicon, so every place looks iden
- `Markdown.tsx` - Small, safe markdown renderer (no HTML injection): code, headings, lists, tables, qu
- `MessageView.tsx` (17K) - 
- `MultiFileWorkspace.tsx` - Builds a sandboxed preview document for HTML files or a single React component. Retu
- `PwaRegister.tsx` - Registers the service worker (installable app) and keeps the Android install prompt 
- `SettingsUI.tsx` - Section, Row, Toggle
- `Sheet.tsx` - Bottom sheet used by the editors in Settings. Escape or tapping outside closes it.
- `StorageBanner.tsx` - One slim line instead of a big banner. Dismissible for the session.
- `StudyCards.tsx` (14K) - Options sometimes arrive already labelled ("A) ..." or "ক) ..."): strip it, the card
- `ToolCards.tsx` - The agent's plan for a multi-step job. It is sent again with fresh statuses as the w
- `ToolPermissions.tsx` (13K) - Set or clear one key. An empty value removes the key so the tool follows its connect
**lib/**
- `. placeholder` - 
- `agents.ts` (12K) - utility = calculator, clock, to-do, clipboard, notices. files = files inside attache
- `api.ts` - ApiResult, apiRequest
- `archive.ts` (10K) - Safe zip extraction. Nothing is ever written to a disk: files are decoded in memory 
- `auth.ts` - safeEqual, passwordConfigured, verifyPassword
- `board.ts` - The whiteboard is one plain-text note the user and the agents both edit. Shared by t
- `calc.ts` - A small safe calculator. No eval: the input is tokenised and evaluated by a recursiv
- `capabilities.ts` - What is really connected right now, read from the server environment (never from the
- `catalog.ts` - * Live model catalogs. Listing models is a metadata call: it spends no tokens and no
- `commands.ts` - Fuzzy model lookup: every word of the query must appear in the model name or id.
- `custom.ts` (12K) - ---------------------------------- keys ----------------------------------
- `drive.ts` (13K) - Legacy flat filename for migration: "chat/123" -> "chat__123.json"
- `failover.ts` (28K) - quota only: a per-minute throttle clears fast, a daily quota does not.
- `files.ts` - image / pdf payload
- `guard.ts` - * Screens untrusted web text with Groq's Llama Prompt Guard 2 (a tiny classifier wit
- `history.ts` - * Shrinks the conversation before it is sent to a model. Keeps the request small (fr
- `http.ts` - Stable public origin of the app (never a per-deployment URL), used for OAuth redirec
- `image.ts` - Aspect, ImageProviderInfo, ImageOk
- `logo.ts` - Hybrid AI Agent emblem as one SVG string (server and client safe). Single source for
- `markers.ts` - Marker text parts (file chips and reply quotes). Plain module: safe on server and cl
- `mcp.ts` (14K) - * A small MCP (Model Context Protocol) client for user-supplied servers over Streama
- `mcpNames.ts` - Names shared by the server (lib/mcp.ts) and the browser (connector screen). No Node-
- `memory.ts` - Edit = same id, new text (delete + add with the same id, kept in place).
- `models.ts` (13K) - * Single source of truth for every model the app can use.
- `office.ts` - Text extraction for Word, Excel and PowerPoint files (the zipped XML formats). No de
- `orchestrator.ts` - Runtime definition (custom agents). Built-in agents are looked up by id.
- `personas.ts` - PERSONAS, normalizePersona, getPersonaOverlay
- `png.ts` - Tiny dependency-free PNG encoder + procedural app icon (no binary files in the repo)
- `profile.ts` - Master user profile + learned answer-style preferences. Pure helpers (client and ser
- `router.ts` - Words that clearly ask for a different job than "save this about me".
- `security.ts` (8K) - Files the AI agent may never modify or delete (auth, secrets handling, CI, OAuth).
- `selfmod.ts` - * The Self-Modifier connection. It is deliberately separate from the normal GitHub a
- `settings.ts` - Saved fallback order per agent (model keys); empty = built-in order.
- `skills.ts` - Agent that handles this command.
- `storage.ts` (14K) - * Drive-first, local-fallback storage for the browser.
- `threads.ts` - * Keeps saved chats small so Drive sync stays fast: big attachments and generated im
- `types.ts` - Permission, Persona, WorkspaceFile
- `useHealth.ts` - Folds in cooldowns this phone remembers, so a restarted server never shows an exhaus
- `vercel.ts` - VercelCfg, vercelConfig, listEnvNames
- `vision.ts` - Shrinks a screenshot to WebP under maxBytes entirely in the browser (no storage cost
- `voice.ts` (12K) - Called with the full text dictated so far in this session (live preview, then final)
**lib/connectors/**
- `. placeholder` - 
- `permissions.ts` - * The client may only make a connector stricter than the server default, never loose
- `registry.ts` (11K) - Category, ConnectMethod, ToolRisk
**lib/tools/**
- `. placeholder` - 
- `board.ts` - * The whiteboard lives on the user's device (and their Drive). The app sends its tex
- `core.ts` - saveMemoryFact, renderMultiFileWorkspace
- `files.ts` (8K) - * A virtual workspace built from the conversation itself: every text file or unpacke
- `github.ts` (18K) - * Enhanced GitHub tools mirroring the official MCP server capabilities.
- `image.ts` - generateImageTool
- `index.ts` - Toolset, buildToolsFor
- `selfmod.ts` - * Same tool names as the normal GitHub and Vercel tools, but bound to the Self-Modif
- `study.ts` - makeQuiz, makeFlashcards
- `utility.ts` - Small everyday tools. `tz` is the user's own time zone, sent by the app.
- `vercel.ts` - * The Vercel tools. Without an argument they use the normal Vercel connection; the S
- `web.ts` - webSearch, readWebPage
- `webhook.ts` - callWebhookConnector
**public/**
- `offline.html` - 
- `sw.js` - Hybrid AI Agent service worker: installable app shell, never caches API calls or pag
- Memory = Whiteboard (v19): one page (`/whiteboard`) holds the notes text and the remembered facts. `lib/orchestrator.ts` adds the notes to every non-incognito chat automatically (first 6000 characters); the board tools still let agents edit them.
- Motion: `.page-in` (route change), `.stagger` (children rise in order), `.unfold` + `Collapse` (animated open/close; do not name a class `collapse`, Tailwind hides it), `.orbit` (thinking indicator). `prefers-reduced-motion` turns it all off.
- Health groups models by provider (tap a provider to see its models). Installable app: manifest link uses `crossOrigin='use-credentials'` so it also works on protected deployment URLs; install from the production address.
