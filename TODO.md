# TODO (one item at a time; tick when merged and READY on Vercel)

Status: [ ] open, [~] in progress, [x] done.

## A. Protect what works
- [x] A1. Confirm production is healthy: main @ b7ea5b3 READY.
- [ ] A2. Smoke-test the live app by hand and list what is broken (owner and AI together): login, chat streams, history, Agents (fallback order), Settings, Connectors, Health, Taskbar, Coding sessions.

## B. Bring back the missing features (branch restore/phases-2b-4, never straight to main)
DONE on branch restore/phases-2b-4 (core files kept as main's, features plugged into planAgent/buildToolset; custom agents restricted to safe tool groups). Source was owner's zip hybrid-ai-agent-v18-batch1-unpushed.zip (repo_snapshot/ = tested tree, 129 files; patches/). Tests live in workpack/.
- [x] B1. Merge the snapshot onto current main. Take main for the 7 conflict files, then re-apply the feature hooks: lib/agents.ts (tool groups files, board, utility, mcp; effectiveChain), lib/orchestrator.ts, lib/tools/index.ts, lib/capabilities.ts, app/(app)/agents/page.tsx. Keep lib/agents/self-modifier.ts and the guard file (do not delete the owner's work).
- [x] B2. tsc --noEmit and next build green; Vercel preview READY.
- [~] B3. (unit + mocked end-to-end pass; owner to click through the live UI) Re-test: editable slash commands, your own agents, zip/Office attachments, calculator/clock/to-do/clipboard/notices, whiteboard page, MCP servers, per-tool permissions.
- [~] B4. (merged via PR; confirm production READY) Merge PR to main; confirm production READY.

## C. Fix what the owner tried and did not work
- [ ] C1. Model chains editor per agent: already exists on the Agents page (Make #1, move up/down, reset). Verify it saves and that the chat route uses body.chains.
- [ ] C2. Each v3 feature (taskbar, tasks API, coding sessions, edith-cli, browser-agent, research, RAG, notifications, local brain): open it, record what fails, fix one at a time. One sub-item per feature.
- [ ] C3. Make the Self-Modifier safe: set Vercel env SELFMOD_GITHUB_BRANCH=EDITH-self-modifyer-agent so it never pushes to main; protect lib/orchestrator.ts, lib/agents.ts, lib/tools/index.ts, app/api/chat/route.ts from it (needs the owner's yes).

## D. Security
- [x] D1. (done in 2e01a93: tools removed) Disable or rewrite lib/tools/code.ts (no arbitrary code with server env) and lib/tools/typescript.ts (use execFile, no shell, fixed arguments, approval).
- [x] D2. SSRF: IPv4-mapped/NAT64/6to4 IPv6 handling in lib/security.ts isPrivateIp (included in the snapshot).

## E. Build health
- [ ] E1. Pin dependency versions (several are "latest"; ai is ^7) and make pnpm-lock.yaml match package.json.
- [ ] E2. Add CI step "npx tsc --noEmit" on pull requests (needs the owner's yes: .github is protected).

## F. Keep context small (so future chats can do more)
- [ ] F1. Split files over 15 KB (AppProviders, ConnectorsDrawer, failover, github.ts, MessageView, settings env and [section] pages, storage.ts) into focused modules, one per PR, behavior unchanged.
- [ ] F2. Keep ARCHITECTURE.md current; it is the only file a new chat must read.

## G. New work from the earlier plan (after A-D)
- [ ] G1. Phase 5: Lead delegates to specialists (including user-made agents it may use; Delegate tool).
- [ ] G2. Phase 6: scheduling and automation (needs an Upstash Redis account and a Vercel cron: ask the owner).
- [ ] G3. Phase 7: sandboxed code run and browse (WASM/Pyodide or a GitHub Actions runner the owner adds by hand; no exec/shell on the server).
- [ ] G4. Open decisions for the owner: brand name (EDITH vs Hybrid AI Agent), Google OAuth "Publish app", rebuild of Gitingest agent / lazy skills / SambaNova only if wanted, done safely.
