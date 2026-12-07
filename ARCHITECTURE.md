# ARCHITECTURE (read this instead of the code)

Private, installable (PWA) multi-agent AI assistant on Vercel's free tier. Next.js 16 App Router, React 19, TypeScript, Tailwind 4, AI SDK 7 (ai, @ai-sdk/google, @ai-sdk/groq, @ai-sdk/openai-compatible, @ai-sdk/react), zod 4. Single-password login (APP_PASSWORD, cookie session, lib/auth.ts). CI uses pnpm. Scripts: dev, build, start, typecheck, test.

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
app/ pages: (app)/page.tsx chat; (app)/layout.tsx; (app)/agents agents + fallback order; (app)/history; (app)/health 13K; (app)/settings/page.tsx hub, settings/[section] appearance/chat/voice/profile/memory/app 16K, settings/env Vercel env editor 17K, settings/self-modifier 11K, settings/commands, settings/custom-agents; taskbar 10K; coding-sessions 8K; privacy, terms; layout.tsx, manifest.ts, globals.css 14K, perf.css.
app/api/ (every route starts with requireAuth except auth): auth (login/logout), chat 8K, settings (connector env), env (Vercel env CRUD), storage (Drive proxy), oauth/google/{start,callback}, health, health/models, health/free, transcribe, selfmod, tasks, tasks/[taskId] (+ events, artifacts), edith-code, edith-cli, browser-agent, research, rag, rag/search, notifications, mcp.
components/: AppProviders 34K (login, settings, memory, profile, ChatEngine, threads), AppShell 13K (drawer nav, PageScroll), ChatScreen, Composer, MessageView 17K, Markdown, MultiFileWorkspace (preview sandbox), ConnectorsDrawer 30K, ApprovalModal, AgentTraceAccordion, StudyCards, SettingsUI, StorageBanner, PwaRegister, Icons, Logo, BrowserSessionSidebar/Drawer, CodingSessionsSidebar, TaskbarSidebar, TaskDetailDrawer, NotificationCenter, ToolPermissions, VoiceSettings.
lib/ core: models.ts 11K, agents.ts 10K, orchestrator.ts 8K, failover.ts 27K, router.ts, skills.ts, commands.ts (slash commands, fuzzy model lookup), history.ts (shrinks history before sending), catalog.ts (live model lists), capabilities.ts (what is really connected), personas.ts, types.ts, http.ts, api.ts.
lib/ data: storage.ts 14K, drive.ts 13K, threads.ts, memory.ts, profile.ts, settings.ts, files.ts, markers.ts, backup.ts, storage-adapter.ts, migrations.ts.
lib/ safety: auth.ts, security.ts 6K, guard.ts (Prompt Guard on web text), selfmod.ts, guards/self-modify-guard.ts.
lib/tools/: index.ts, core.ts (saveMemoryFact, renderMultiFileWorkspace), github.ts 18K, vercel.ts, web.ts, image.ts, study.ts, webhook.ts, selfmod.ts, utility.ts, board.ts, files.ts, browser.ts, research.ts.
lib/tasks/: types, store 12K, queue, recovery, sync (durable task engine, persisted via storage/Drive).
other lib: connectors/{registry,permissions}, edith-code/manager, local-brain/manager, nvidia/resources, rag/{system,embeddings}, sdk/orchestrator, free-only-router, provider-resilience, image, voice, vision, png, logo, vercel, useHealth, archive.ts, office.ts, board.ts, mcp.ts, mcpNames.ts, calc.ts, custom.ts.
Root: .github/workflows/ci.yml (pnpm install --frozen-lockfile, tsc, next build, vitest), AGENTS.md (Next.js agent-rules block, auto-managed), README.md, .env.example (all env names), skills/ (ignore), public/{sw.js,offline.html}.

## 4. Data and storage
Browser keeps settings (hya:settings), cooldowns (hya:cooldowns), profile, whiteboard and the unsent draft in localStorage; chats, memory facts and settings also sync to Google Drive (drive.file scope) through lib/storage.ts with an IndexedDB fallback and a retry queue. Storage keys look like prefs/settings, prefs/permissions, chat/ID, memory/facts, tasks/ID, task-events/ID. Server env (Vercel): APP_PASSWORD, GEMINI_API_KEY, GROQ_API_KEY, VERCEL_TOKEN (+ VERCEL_TEAM_ID), GOOGLE_CLIENT_ID/SECRET, SELFMOD_GITHUB_TOKEN, SELFMOD_VERCEL_TOKEN, SELFMOD_GITHUB_BRANCH; more in .env.example.

## 5. Known state (update at the end of each session)
- Production main @ b7ea5b3 is READY (merge of edith-upgrade-v3 + fix-chat). Older main commits after 2dd9f06 (the Self-Modifier line) all failed to build.
- Lineage: 2dd9f06 last green of the original app -> Self-Modifier commits (failed, rewrote agents) -> 55d09b7 -> v3 merge (task engine, taskbar, coding sessions, CLI bridge, research, RAG) -> b7ea5b3.
- **NOW MERGED on Kilo-cli-work branch**: editable slash commands, user-made agents, zip/.docx/.xlsx/.pptx attachments, built-in tools (calculator, clock, to-do card, clipboard, notices, whiteboard + Whiteboard page, file tools over zips), user MCP servers, per-tool permissions, IPv6-aware SSRF guard. Conflicts resolved in 7 files: app/(app)/agents/page.tsx, lib/agents.ts, lib/agents/self-modifier.ts, lib/capabilities.ts, lib/guards/self-modify-guard.ts, lib/orchestrator.ts, lib/tools/index.ts.
- **UNSAFE TOOLS REMOVED**: lib/tools/code.ts and lib/tools/typescript.ts no longer exist (deleted in snapshot).
- **Self-Modifier secured**: Uses SELFMOD_GITHUB_TOKEN on branch EDITH-self-modifyer-agent; protected paths (lib/orchestrator.ts, lib/agents.ts, lib/tools/index.ts, app/api/chat/route.ts, lib/failover.ts, lib/security.ts, lib/auth.ts, lib/http.ts, app/api/auth/route.ts, app/api/settings/route.ts, next.config.ts, .gitignore, package.json, tsconfig.json, app/layout.tsx, app/page.tsx, app/globals.css, app/api/storage/route.ts, lib/storage.ts, lib/drive.ts) cannot be modified.
- **CI added**: .github/workflows/ci.yml runs typecheck, tests, and build on PRs.
- **Browser agent connected**: app/api/browser-agent/route.ts now uses Playwright manager (lib/browser/manager.ts).
- **RAG persisted**: lib/rag/system.ts now uses storage adapter for persistence; API at app/api/rag/route.ts.
- Stale branches: edith-fix-model-chains, edith-upgrade-v3 (superseded; do not delete without the owner's yes).