# ARCHITECTURE (read this instead of the code)

Private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Next.js 16 App Router, React 19, TypeScript, Tailwind 4, AI SDK 7 (ai, @ai-sdk/google, @ai-sdk/groq, @ai-sdk/openai-compatible, @ai-sdk/react), zod 4. Single-password login (APP_PASSWORD, cookie session, lib/auth.ts). CI uses pnpm. Scripts: dev, build, start, typecheck.

## 1. How one chat message flows
1. Browser: components/AppProviders.tsx (ChatEngine) builds the request in DefaultChatTransport.prepareSendMessagesRequest: messages, agent, saved model chains (settings.chains), thinking levels (settings.efforts), memory, profile, permissions, cooldowns.
2. app/api/chat/route.ts POST: requireAuth -> read body -> pick the agent (normalizeAgent, or routeIntent in lib/router.ts when agent is "auto"; slash skills in lib/skills.ts) -> planAgent in lib/orchestrator.ts (tool groups -> tools, system prompt, persona, profile, memory) -> model chain from lib/failover.ts (getChain, createFailoverModel: health ledger, quota cooldowns, first-token timeout, per-model thinking level) -> instantiateAgent (AI SDK ToolLoopAgent) -> streamed response.
3. Tools live in lib/tools/*, are built per request by lib/tools/index.ts (buildToolsFor); risky ones return an approval request. components/ApprovalModal.tsx shows Approve/Deny; nothing runs until the person decides.
4. Reply renders in components/MessageView.tsx; finished chats are saved through lib/storage.ts (Drive first, IndexedDB fallback).

## 2. Where to edit for X (open only these files)
| Task | Files |
| --- | --- |
| Add or reorder a model or provider | lib/models.ts (single source of truth), lib/agents.ts (chains), lib/failover.ts (createNode per provider) |
| Agent prompt, tools, thinking level | lib/agents.ts |
| Per-agent fallback order UI | app/(app)/agents/page.tsx (writes settings.chains); server: effectiveChain in lib/agents.ts and body.chains in app/api/chat/route.ts |
| New tool | new lib/tools/NAME.ts, register in lib/tools/index.ts, tool-group names in lib/orchestrator.ts |
| Connectors (GitHub, Vercel, Drive, webhooks, keys) | lib/connectors/registry.ts, lib/connectors/permissions.ts, components/ConnectorsDrawer.tsx, app/api/settings/route.ts, lib/vercel.ts |
| Approval / trace UI | components/ApprovalModal.tsx, components/AgentTraceAccordion.tsx |
| Settings screens | app/(app)/settings/**, lib/settings.ts, components/SettingsUI.tsx |
| Storage, Drive sync, Google OAuth | lib/storage.ts, lib/drive.ts, app/api/storage/route.ts, app/api/oauth/google/* |
| Memory, profile | lib/memory.ts, lib/profile.ts, lib/tools/core.ts |
| Voice and transcription | lib/voice.ts, app/api/transcribe/route.ts |
| Image generation | lib/image.ts, lib/tools/image.ts |
| Quizzes and flashcards | lib/tools/study.ts, components/StudyCards.tsx |
| Model health page | app/(app)/health/page.tsx, app/api/health/*, lib/useHealth.ts, ledger in lib/failover.ts |
| Self-Modifier (agent that edits this repo) | lib/selfmod.ts, lib/tools/selfmod.ts, app/api/selfmod/route.ts, app/(app)/settings/self-modifier/page.tsx, lib/guards/self-modify-guard.ts, lib/agents/self-modifier.ts |
| Security rules, protected files, SSRF | lib/security.ts |
| Task engine (v3) | lib/tasks/*, app/api/tasks/**, app/taskbar/page.tsx |
| Coding sessions and CLI bridge (v3) | app/coding-sessions/page.tsx, app/api/edith-code/route.ts, lib/edith-code/manager.ts, app/api/edith-cli/route.ts |
| Browser agent, research, RAG, notifications (v3) | app/api/browser-agent/route.ts, app/api/research/route.ts, app/api/rag/** + lib/rag/system.ts, app/api/notifications/route.ts |
| Local models, NVIDIA, free-only policy (v3) | lib/local-brain/manager.ts, lib/nvidia/resources.ts, lib/free-only-router.ts, lib/provider-resilience.ts |
| Look and feel | app/globals.css (tokens), app/perf.css, components/Icons.tsx, components/Logo.tsx |
| PWA | app/manifest.ts, public/sw.js, components/PwaRegister.tsx, lib/png.ts, lib/logo.ts, app/icons/[name]/route.ts |

## 3. File map (size, job)
app/ pages: (app)/page.tsx chat; (app)/layout.tsx; (app)/agents agents + fallback order; (app)/history; (app)/health 13K; (app)/settings/page.tsx hub, settings/[section] appearance/chat/voice/profile/memory/app 16K, settings/env Vercel env editor 17K, settings/self-modifier 11K; taskbar 10K; coding-sessions 8K; privacy, terms; layout.tsx, manifest.ts, globals.css 14K, perf.css.
app/api/ (every route starts with requireAuth except auth): auth (login/logout), chat 8K, settings (connector env), env (Vercel env CRUD), storage (Drive proxy), oauth/google/{start,callback}, health, health/models, health/free, transcribe, selfmod, tasks, tasks/[taskId] (+ events, artifacts), edith-code, edith-cli, browser-agent, research, rag, rag/search, notifications.
components/: AppProviders 34K (login, settings, memory, profile, ChatEngine, threads), AppShell 13K (drawer nav, PageScroll), ChatScreen, Composer, MessageView 17K, Markdown, MultiFileWorkspace (preview sandbox), ConnectorsDrawer 30K, ApprovalModal, AgentTraceAccordion, StudyCards, SettingsUI, StorageBanner, PwaRegister, Icons, Logo.
lib/ core: models.ts 11K, agents.ts 10K, orchestrator.ts 8K, failover.ts 27K, router.ts, skills.ts, commands.ts (slash commands, fuzzy model lookup), history.ts (shrinks history before sending), catalog.ts (live model lists), capabilities.ts (what is really connected), personas.ts, types.ts, http.ts, api.ts.
lib/ data: storage.ts 14K, drive.ts 13K, threads.ts, memory.ts, profile.ts, settings.ts, files.ts, markers.ts.
lib/ safety: auth.ts, security.ts 6K, guard.ts (Prompt Guard on web text), selfmod.ts, guards/self-modify-guard.ts.
lib/tools/: index.ts, core.ts (saveMemoryFact, renderMultiFileWorkspace), github.ts 18K, vercel.ts, web.ts, image.ts, study.ts, webhook.ts, selfmod.ts, code.ts and typescript.ts (UNSAFE, see TODO).
lib/tasks/: types, store 12K, queue, recovery, sync (durable task engine, persisted via storage/Drive).
other lib: connectors/{registry,permissions}, edith-code/manager, local-brain/manager, nvidia/resources, rag/system, sdk/orchestrator (second orchestrator from v3; check which one app/api/chat/route.ts imports before editing), free-only-router, provider-resilience, image, voice, vision, png, logo, vercel, useHealth.
Root: .github/workflows/ci.yml (pnpm install --frozen-lockfile, tsc, next build), AGENTS.md (Next.js agent-rules block, auto-managed), README.md, .env.example (all env names), skills/ (ignore), public/{sw.js,offline.html}.

## 4. Data and storage
Browser keeps settings (hya:settings), cooldowns (hya:cooldowns), profile, whiteboard and the unsent draft in localStorage; chats, memory facts and settings also sync to Google Drive (drive.file scope) through lib/storage.ts with an IndexedDB fallback and a retry queue. Storage keys look like prefs/settings, prefs/permissions, chat/ID, memory/facts, tasks/ID, task-events/ID. Server env (Vercel): APP_PASSWORD, GEMINI_API_KEY, GROQ_API_KEY, VERCEL_TOKEN (+ VERCEL_TEAM_ID), GOOGLE_CLIENT_ID/SECRET, SELFMOD_GITHUB_TOKEN, SELFMOD_VERCEL_TOKEN, SELFMOD_GITHUB_BRANCH; more in .env.example.

## 5. Known state (update at the end of each session)
- main contains the v3 line (task engine, taskbar, coding sessions, CLI bridge, research, RAG) PLUS the restored phases 2b-4: editable slash commands (`lib/commands.ts`, settings/commands), user-made agents (`lib/custom.ts`, settings/custom-agents), zip/.docx/.xlsx/.pptx attachments (`lib/archive.ts`, `lib/files.ts`, `lib/tools/files.ts`), built-in tools (`lib/tools/utility.ts` calculator/clock/to-do/clipboard/notices, `lib/tools/board.ts` + Whiteboard page), user MCP servers (`lib/mcp.ts`, `app/api/mcp`, components/ToolPermissions.tsx), per-tool permissions.
- Wiring: `lib/agents.ts` (ToolGroup includes files/board/utility/mcp; `AgentDef.prompt`; `BASE`), `lib/orchestrator.ts` `planAgent`/`buildToolset` accept `def`, `extraGroups`, `whiteboard`, `tz`, `messages`, `extraSpecialists`, `mcp`, `mcpSummary`. A custom agent is limited to `CUSTOM_TOOLS` (never GitHub, Vercel, Self-Modifier).
- `lib/tools/code.ts` and `lib/tools/typescript.ts` were removed (security). The Self-Modifier files stay (`lib/agents/self-modifier.ts`, `lib/guards/self-modify-guard.ts`); set SELFMOD_GITHUB_BRANCH so it never pushes to main.
- Two overlapping systems exist in `lib/orchestrator.ts`: `planAgent`/`instantiateAgent` (the one app/api/chat uses) and the `Orchestrator` class + ToolDef map in `lib/tools/index.ts` (v3, not used by chat). Do not mix them.
- Tests live in the owner's zip (`workpack/tests/unit`); run with `npx tsx`. Expected: phase3 95, mcp 49, router 28, voice 22, custom 68 of 70 (2 outdated expectations: Coder maxSteps 6, 20 built-in agents).
- Stale branches: edith-fix-model-chains, edith-upgrade-v3 (superseded; do not delete without the owner's yes).
