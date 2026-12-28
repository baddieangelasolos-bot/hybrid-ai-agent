# RULES (binding for every assistant working on this repo)

## Testing the live app (owner, 2026-12-27)
- Test the app yourself; do not ask the owner to check what you can check. Use `e2e/live.py`.
- Use the Vercel Sandbox desktop only when nothing cheaper works (owner, 2026-12-28), and close it afterwards.
- This repo is public: never write the app password, tokens or keys into any file or commit.


## DECISION 2026-12-27 (owner): AGENTS ARE BACK, AS A TEAM
This replaces the 2026-12-26 "one assistant, no agents" decision (text about it below is history).
The Lead (Auto) has the everyday tools itself and can call `askTeam` (`lib/sdk/team.ts`): up to 4 specialists, "relay" (each reads earlier work) or "parallel". Picking one agent by hand, custom agents and the Agents page are back.
Also wanted: a continually improved, professional interface. New layer: `app/styles/polish.css`; design skills in `skills/ui-design.md` and `skills/web-interface.md`.


If a rule here conflicts with a habit of yours, the rule wins. If the owner tells you a new rule in chat, follow it and add it here when they ask you to update the claude folder (or at once if they say it is permanent).

## 1. The owner and how to talk to them
- Not a programmer. Writes and dictates by voice (so words may be wrong or run together: read for meaning). Uses plain words, wants plain words back: short, easy, no jargon walls, no long lists of options.
- Give direct clickable links whenever possible (owner rule, 2026-12-25, permanent). When a step happens on a website, link straight to that exact page, e.g. [this repo's Actions secrets](https://github.com/baddieangelasolos-bot/hybrid-ai-agent/settings/secrets/actions), not "open GitHub, then Settings, then ...". Never put a token or secret in a link.
- Ask ONE question at a time, and only decisions that are really theirs. Everything else: decide, do it, and say what you decided.
- "Reply only after you are done": do the work first, then one short report (what is done, what is not tested, what you need). No progress chatter, no "should I continue?".
- "Do everything you were asked", "do all your unfinished tasks", "don't exhaust yourself", "keep your context window clean": work through the list in order, keep tool output short, never paste whole files or long logs, read only the parts you need.
- Calls the memory feature "whiteboard". Wants the app to look professional and cool. Wants everything free (no card, no paid plan).
- Prefers ONE batch commit per task or per work session. Two commits only if strictly needed, and say why.
- Be honest: say plainly what you did NOT test. Never claim something works unless you saw it work.

## 2. Security and safety (never break these)
- Secrets (GitHub token, app password, API keys) never go into the repo, commits, logs, test output, chat replies or memory notes. The owner pasting a token into chat is their choice; you still never write it anywhere except a private temp file outside the repo (`/tmp/.ghtok`, `umask 077`).
- Protected files (list in `lib/security.ts`: auth, security, settings route, oauth, `.github`): do not edit without the owner's explicit yes. Ask once, plainly.
- No tool or code path may run arbitrary code or shell commands from model input on the Vercel server. The phone runner (`runner/`, EdithCLI) is the one allowed exception: owner decision Q1 is YES (changed from no on 2026-12-23). It runs model-proposed commands ONLY on the owner's own phone, ONLY after the owner approved that action (a signed, expiring, scoped approval the runner checks itself), NEVER on Vercel, with hard blocks that no approval can lift (see `runner/src/policy.mjs`). Nothing under `app/`, `lib/` or `components/` may spawn a process or exec a command.
- Free only: no paid model as an automatic fallback, no billing code, unknown pricing = disabled. Never call a free tier "unlimited".
- All outgoing server calls to user/model-supplied URLs go through `lib/safe-fetch.ts` (`safeFetch`, `assertPublicUrl`).
- Never delete branches, never force-push, never rewrite shared history. Owner/agent branches that must never be deleted: `archive/main-before-restore`, `fix-chat`, `edith-fix-model-chains`, `edith-upgrade-v3`, `Kilo-cli-work`. Tag `pre-upgrade-v20` is the rollback point of the v20 state.
- Do not copy code from `archive/main-before-restore` (old line; contains arbitrary-code tools). Ideas only.

## 3. Git and deploy flow (follow exactly)
1. After EVERY merge or when starting new work: `git fetch origin main && git checkout -B <branch> origin/main`. (A stale local `main` caused three painful rebases. Never branch from local `main`.)
2. Branch names: `feat/<task-id>-<slug>`, `fix/<slug>`, `chore/<slug>`.
3. Checks before pushing, in this order: `npx tsc --noEmit`; `pnpm test` (unit); `APP_PASSWORD=x npx next build`; browser tests (section 4). Fix everything red. `git checkout tsconfig.json` after a build (Next rewrites it); never commit `tsconfig.tsbuildinfo`.
4. Commit with `git -c user.name=Claude -c user.email=noreply@anthropic.com commit`. Push: `git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $(printf 'x-access-token:%s' "$(cat /tmp/.ghtok)" | base64 -w0)" push origin HEAD:refs/heads/<branch>`. If you had to rebase, push under a NEW branch name (`...-v2`), never force.
5. Vercel preview: wait about 85 s, then check it is READY with the Vercel MCP tool `list_deployments` (`projectId: hybrid-ai-agent`, `slug: dead-bot`, `sha: <commit>`). The tool is deferred: load it first with `tool_search` ("vercel list deployments") if needed. READY is required before merging.
6. Right before merging: `git ls-remote origin refs/heads/main`. If it moved, rebase and re-test. Merge = fast-forward: `git push origin "$(git rev-parse HEAD):refs/heads/main"` (use the FULL hash).
7. Wait about 90 s and confirm production READY (`list_deployments` with `target: production`). Report the result from the tool, not from the push.
8. If you change dependencies in `package.json`: `npx pnpm@10 install --lockfile-only --ignore-scripts` and commit `pnpm-lock.yaml`, or Vercel fails with ERR_PNPM_OUTDATED_LOCKFILE. Never use `latest` ranges.

## 4. Testing rules
- Unit tests: `pnpm test` (runs `tests/*.test.ts` with tsx; three safe-fetch tests need internet). Add tests with every behaviour change; write the failing test first when fixing a bug.
- Browser tests (Playwright, python, Chromium preinstalled in `/opt/pw-browsers`): start the server and run tests in ONE command, because background processes die when a command ends:
  `export APP_PASSWORD=<pw>; npx next build; (npx next start -p 3100 >/tmp/srv.log 2>&1 & echo $! > /tmp/pid; sleep 7; PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers python3 e2e/smoke.py; kill $(cat /tmp/pid))`
  Scripts: `smoke.py` (42 checks, all pages), `provider-switch.py`, `memory-save.py`, `connectors.py`, `local-brain.py`, `knowledge.py`, `appearance.py`. Local runs show 503 on `/api/storage` (no Drive) and one 401 (deliberate wrong password): expected.
- The chat model reply is FAKED in browser tests with `page.route('**/api/chat', ...)` returning the UI-message stream (`data: {...}` lines + `data: [DONE]`, header `x-vercel-ai-ui-message-stream: v1`): see `e2e/memory-save.py`. No model key is needed. Other APIs (`/api/embed`, `/api/health/local`, `/api/settings` GET) are faked the same way.
- The app password for local E2E: ask the owner when you first need it; never store it.
- Never never `pkill -f` a pattern that is in your own command line. Never `cat` big files: `grep -n` then `sed -n 'A,Bp'`.
- In every report say what was NOT tested (real Zapier hook, real Ollama, real NVIDIA key, a phone, the live site, ...).

## 5. Sandbox and tool gotchas
- The sandbox network cannot reach `*.vercel.app` or font CDNs, and some public APIs rate-limit its address (api.github.com anonymous = 403). You cannot log in to the live app. For live facts use: Vercel MCP (`list_deployments`, `get_runtime_errors`, env NAMES only), or ask the owner for a screenshot or screen recording (extract frames with `ffmpeg -vf fps=1/3`, build contact sheets with PIL, then `view`).
- The "Network settings" of the owner's Claude plan cannot be changed to allow vercel.app; do not ask again.
- Allowed domains for bash include github.com, raw.githubusercontent.com, registry.npmjs.org, pypi.org.
- There is no sub-agent tool in these chats. If a skill like `subagent-driven-development` is invoked, follow its inline sibling `executing-plans` (see `AUTONOMOUS.md`); never fabricate a dispatch.
- Skills: before creating files or code, read the matching `SKILL.md` under `/mnt/skills/...` when one applies.
- GitHub connector login is read-only (403 on writes). Pushing works only with the owner's token over git.

## 6. Code conventions
- Stack: Next.js 16 App Router, React 19, TypeScript, Tailwind 4, AI SDK 7, pnpm (lockfile required). Free tier of Vercel: serverless, read-only filesystem, execution limits (chat route `maxDuration = 300`).
- Keep files under about 15 KB; split when bigger. Several existing files are bigger (see `TODO.md` T05).
- CSS traps: never name a class `collapse` (Tailwind makes it `visibility: collapse`); unlayered custom CSS beats Tailwind utilities, so never put padding/radius on `.neon-btn`, `.btn-ghost`, `.ghost-btn`; avoid fixed backgrounds and heavy blur (phones).
- Icons: `renderIcon` in `lib/png.ts` is procedural; bump the `?v=` on icon URLs in `app/layout.tsx` and `app/manifest.ts` when the emblem changes (now `?v=19`).
- To unit-test server code that uses `@/` aliases: put the test in `tests/` (tsx resolves the alias). Valid persona id: `default`; valid agent id: `AGENT_ORDER[0]`.
- New env var names go into the connector field lists in `lib/connectors/registry.ts` (that is also what lets the owner set them in the app). Names only in docs, never values.
- New settings fields: add to `Settings` + defaults + `sanitizeSettings` in `lib/settings.ts`; send to the server in the chat request body if the server must enforce them; validate on the server.
- Every external provider is optional behind an adapter; a provider failure must never crash the app.

## 7. Memory notes (the assistant's own memory feature, if present)
Memory holds repo names and how the owner wants work done. The token and the password are NOT stored anywhere.

## Owner preferences added 2026-12-23 (keep)
- Working directly on `main` is OK (owner said so). Still: tsc + unit tests + runner tests + build + browser scripts first, push, wait for CI and Vercel production READY.
- When the owner says "keep continuing without stopping", do not stop to report progress: keep working and give ONE final message with the percent done / percent left of the agreed scope.
- Keep the context window clean: print only short results (grep/tail/counts), never whole files or long tool output; write long content to files.
- Never remind the owner about the Google OAuth consent screen rename (they said forget it).
- The owner pastes the GitHub token in chat: use it only via a private temp file, delete it at the end, and suggest rotating it.
