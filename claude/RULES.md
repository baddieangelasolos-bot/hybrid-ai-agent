# Rules (standing rules, read all of them)

Add a rule here whenever the owner gives an instruction or a correction. If a rule conflicts with a habit of yours, the rule wins. Never delete a rule unless the owner withdraws it.

## 1. The owner and how to talk to them
- Not a programmer. Writes and dictates by voice (so words may be wrong or run together: read for meaning). Uses plain words, wants plain words back: short, easy, no jargon walls, no long lists of options.
- Give direct clickable links whenever possible (owner rule, 2026-12-25, permanent). When a step happens on a website, link straight to that exact page, e.g. [this repo's Actions secrets](https://github.com/baddieangelasolos-bot/hybrid-ai-agent/settings/secrets/actions), not "open GitHub, then Settings, then ...". Never put a token or secret in a link.
- Ask ONE question at a time, and only decisions that are really theirs. Everything else: decide, do it, and say what you decided.
- "Reply only after you are done": do the work first, then one short report (what is done, what is not tested, what you need). No progress chatter, no "should I continue?".
- "Do everything you were asked", "do all your unfinished tasks", "don't exhaust yourself", "keep your context window clean": work through the list in order, keep tool output short, never paste whole files or long logs, read only the parts you need.
- Calls the memory feature "whiteboard". Wants the app to look professional and cool. Wants everything free (no card, no paid plan).
- "Keep continuing without stopping": give ONE final message with the percent done and left of the agreed scope.
- Never remind the owner about the Google OAuth consent screen rename (they said forget it).
- The owner pastes the GitHub token in chat: keep it in a private temp file, delete it at the end, suggest rotating it.
- Prefers ONE batch commit per task or per work session. Two commits only if strictly needed, and say why.
- Be honest: say plainly what you did NOT test. Never claim something works unless you saw it work.

## 2. Security and safety (never break these)
- Secrets (GitHub token, app password, API keys) never go into the repo, commits, logs, test output, chat replies or memory notes. The owner pasting a token into chat is their choice; you still never write it anywhere except a private temp file outside the repo (`/tmp/.ghtok`, `umask 077`).
- Protected files (list in `lib/security.ts`: auth, security, settings route, oauth, `.github`): the owner allowed edits when a task needs it (Q6, 2026-12-21); say what changed in the commit message.
- No tool or code path may run arbitrary code or shell commands from model input on the Vercel server. The phone runner (`runner/`, EdithCLI) is the one allowed exception: owner decision Q1 is YES (first no, then yes). It runs model-proposed commands ONLY on the owner's own phone, ONLY after the owner approved that action (a signed, expiring, scoped approval the runner checks itself), NEVER on Vercel, with hard blocks that no approval can lift (see `runner/src/policy.mjs`). Nothing under `app/`, `lib/` or `components/` may spawn a process or exec a command.
- Free only: no paid model as an automatic fallback, no billing code, unknown pricing = disabled. Never call a free tier "unlimited".
- All outgoing server calls to user/model-supplied URLs go through `lib/safe-fetch.ts` (`safeFetch`, `assertPublicUrl`).
- Never delete branches, never force-push, never rewrite shared history. Owner/agent branches that must never be deleted: `archive/main-before-restore`, `fix-chat`, `edith-fix-model-chains`, `edith-upgrade-v3`, `Kilo-cli-work`. Tag `pre-upgrade-v20` is the rollback point of the v20 state.
- Do not copy code from `archive/main-before-restore` (old line; contains arbitrary-code tools). Ideas only.

## Working size (owner, 2026-12-29)
**Do tasks one after another without stopping to report** (owner, 2026-12-30: saves context). Report once, when the list is done or blocked.
The context must not fill up with the repo or with finished work: follow "Saving context" in `CLAUDE.md`. `claude/TODO.md` is the to-do list every chat updates.

## 3. Git and deploy flow (follow exactly)
1. Working directly on `main` is OK (owner). Start from fresh `origin/main`: `git fetch origin main && git checkout -B main origin/main`.
2. Before pushing, fix everything red: `npx tsc --noEmit`; `npm test`; `APP_PASSWORD=x npx next build`; the browser tests that cover the change (section 4). Then `git checkout tsconfig.json` (Next rewrites it); never commit `tsconfig.tsbuildinfo`.
3. Commit with `git -c user.name=Claude -c user.email=noreply@anthropic.com commit`. Push with the token as a header (`claude/AUTONOMOUS.md` section 1). Never force: if `main` moved, rebase and re-test.
4. Wait for CI and the Vercel production deployment of that commit to be READY (Vercel MCP `list_deployments`, `projectId: hybrid-ai-agent`, `slug: dead-bot`). Report the result from the tool, not from the push.
5. If you change dependencies in `package.json`: `npx pnpm@10 install --lockfile-only --ignore-scripts` and commit `pnpm-lock.yaml`, or Vercel fails with ERR_PNPM_OUTDATED_LOCKFILE. Never use `latest` ranges.

## 4. Testing rules
- Unit tests: `pnpm test` (runs `tests/*.test.ts` with tsx; three safe-fetch tests need internet). Add tests with every behaviour change; write the failing test first when fixing a bug.
- Browser tests (Playwright, python, Chromium preinstalled in `/opt/pw-browsers`): start the server and run tests in ONE command, because background processes die when a command ends:
  `export APP_PASSWORD=<pw>; npx next build; (npx next start -p 3100 >/tmp/srv.log 2>&1 & echo $! > /tmp/pid; sleep 7; PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers python3 e2e/smoke.py; kill $(cat /tmp/pid))`
  Scripts: `smoke.py` (42 checks, all pages), `provider-switch.py`, `memory-save.py`, `connectors.py`, `local-brain.py`, `knowledge.py`, `appearance.py`. Local runs show 503 on `/api/storage` (no Drive) and one 401 (deliberate wrong password): expected.
- The chat model reply is FAKED in browser tests with `page.route('**/api/chat', ...)` returning the UI-message stream (`data: {...}` lines + `data: [DONE]`, header `x-vercel-ai-ui-message-stream: v1`): see `e2e/memory-save.py`. No model key is needed. Other APIs (`/api/embed`, `/api/health/local`, `/api/settings` GET) are faked the same way.
- Local browser tests use any made-up password of 8+ characters. The live app password comes from memory or the owner; never write it in the repo.
- Never `pkill -f` a pattern that is in your own command line. Never `cat` big files: `grep -n` then `sed -n 'A,Bp'`.
- In every report say what was NOT tested (real Zapier hook, real Ollama, real NVIDIA key, a phone, the live site, ...).

### Live app (owner, 2026-12-27)
- Test the app yourself; do not ask the owner to check what you can check. Use `e2e/live.py`.
- Do not create a Vercel sandbox for routine checks (owner, 2026-12-29: too slow, burns limits). Test a local build; if only the live site can show the fault, ask the owner first, use one and close it.
- This repo is public: never write the app password, tokens or keys into any file or commit.

## 5. Sandbox and tool gotchas
- The sandbox network cannot reach `*.vercel.app` or font CDNs, and some public APIs rate-limit its address (api.github.com anonymous = 403). From this sandbox you cannot log in to the live app (use the Vercel desktop, see AUTONOMOUS.md). Other sources: Vercel MCP (`list_deployments`, `get_runtime_errors`, env NAMES only), or ask the owner for a screenshot or screen recording (extract frames with `ffmpeg -vf fps=1/3`, build contact sheets with PIL, then `view`).
- The owner may or may not be able to allow `hybrid-ai-agent.vercel.app` in network settings: try once, do not nag.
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

## 7. Memory notes
Memory holds how the owner wants work done. The owner asked (2026-12-27) for the app password to be remembered there for live testing. Tokens are not stored. Neither ever goes into this public repo.

## Standing decisions about the product
- Agents work as a team (2026-12-27, replaces "one assistant, no agents"): the Lead has everyday tools and `askTeam`.
- The interface must be professional and creative; do a second full design pass after the features are built.
- "I wanna migrate" means stop at once, push what is green, run `claude/UPDATE_PROTOCOL.md`.

## Way of working (owner, 2026-12-31 and 2027-01-01)
1. `claude/TODO.md` holds only unfinished items. Finished and verified: delete it there and record it in `claude/ARCHITECTURE.md`, same commit.
2. One item at a time, until everything that can be done is done. Find files with `claude/ARCHITECTURE.md`; open only the lines you need.
3. Forget finished or unrelated work: do not reread, repeat or print it.
4. Talk less, work more: no progress reports between items. Report once at the end: done, not verified, blocked on the owner. Never tick what was not verified.
5. Keep history short: drop change notes that are too old to matter.

## Building rules
- Extend what exists; no duplicate systems. Keep routes, data formats, user data and env-var names; a migration needs a rollback path.
- Idempotency keys on every side effect; never retry a consequential action without checking whether it already happened.
- Mobile first, touch friendly, accessible, honour reduced motion.
- The Vercel layer stays light; heavy work goes to external workers, tunnels or MCP bridges.
