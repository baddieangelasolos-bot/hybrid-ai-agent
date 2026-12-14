# TODO (one item at a time; tick when merged and READY on Vercel)

Status: [ ] open, [~] in progress, [x] done.

## Done
- [x] Restored the state of fef6476 (+ the two small tool commits) as forward commits; old main kept on branch `archive/main-before-restore`.
- [x] Restored phases 2b-4: custom agents, editable slash commands, zip/Office files, built-in tools, whiteboard, MCP servers, per-tool permissions.
- [x] Free models from Mistral, SambaNova, DeepSeek (pay-as-you-go, placed last) and Experiential Labs added to every agent's fallback chain.
- [x] Interface redesign (slate palette, one solid accent, solid headers, grouped lists, compact Model health and Environment screens).

## Needs the owner
- [x] Experiential Labs (provider key `experimental`): address `https://api.experientiallabs.ai/v1` and model `gpt-6-luna` set in Vercel. Other free model there: `deepseek-v4.1-flash-1017`. Free plan limit: 10 requests a minute per model, 1M tokens a day. Verify on /health.
- [ ] Click through the live app and report anything that looks wrong (Agents, Settings, Slash commands, Your own agents, Whiteboard, a zip attachment, Health, Environment).
- [ ] Decide which v3 features to bring back from `archive/main-before-restore` (task engine and taskbar, coding sessions, CLI bridge, research, RAG, notifications). One at a time, each on its own branch.

## Open
- [ ] "Local backup mode" banner (owner action, probable cause): Google expires OAuth refresh tokens after 7 days while the OAuth app is in "Testing" mode. Fix: Google Cloud > Google Auth Platform > Audience > Publish app, then Settings > Connectors > Google Drive > Authorize again. The waiting chats then sync by themselves. (Not verified against Google: `lib/drive.ts` reports `invalid_grant` as an auth problem.)
- [x] Dependencies that were `latest` are pinned (`@ai-sdk/*`); keep `pnpm-lock.yaml` in step.
- [ ] Split files over 15 KB into focused modules, one per PR, behaviour unchanged (`components/AppProviders.tsx`, `components/ConnectorsDrawer.tsx`, `lib/failover.ts`, `lib/tools/github.ts`, `components/MessageView.tsx`, settings `env` and `[section]` pages, `lib/storage.ts`).
- [ ] Add a CI step `npx tsc --noEmit` for pull requests (`.github` is protected: needs the owner's yes).
- [ ] Self-Modifier: `SELFMOD_GITHUB_BRANCH` is already `EDITH-self-modifyer-agent` in Vercel, so it does not push to main. Keep it that way.

## Later phases
- [ ] Phase 5: the Lead delegates to specialists (including custom agents it may use).
- [ ] Phase 6: scheduling and automation (needs an Upstash Redis account and a Vercel cron: ask the owner).
- [ ] Phase 7: sandboxed code run and browse (WASM/Pyodide or a GitHub Actions runner the owner adds by hand; no exec or shell on the server).

## E2E
- [x] `e2e/smoke.py`: Playwright smoke test (login, 16 pages, chat send, mobile). Last run on main `e252299`: 35 checks, all pass. Provider calls need real keys and were not part of it.
