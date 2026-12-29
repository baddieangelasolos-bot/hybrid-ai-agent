# Handover (living file: refresh it with `claude/UPDATE_PROTOCOL.md`)

**Last updated: 2026-12-29** (claude folder rebuilt and reviewed). Earlier history: `claude/CHANGELOG.md` and git.

## 1. What EDITH is
- A personal AI assistant web app used from an Android phone: chat, a team of agents, code with live preview, web research, study help, pictures, memory, phone tasks.
- Next.js on Vercel. Storage: Cloudflare D1 through a Worker (`workers/durable-kv/`) and Google Drive. Models: free tiers with automatic fallback (`lib/failover.ts`).
- The phone runner (`runner/`) executes approved commands on the owner's phone only.

## 2. State
- Deploys from `main` are green.
- Live test 2026-12-28: login OK; a simple question answered in 9 s (Gemini 4 Hydrogen).
- Team request at commit ac4e3c5: took 273 s, members timed out, no game built.
- Fix 08393be + 8ea092f verified live 2026-12-29: "plan, build and review a spiderman game" showed the team card (Writer, Coder, Reasoner, one after another) and a Preview, no page errors. Do not repeat this test.
- Not confirmed: the generated game did not visibly start on click or Space (Time stayed 0). Try it by hand before calling it a bug.
- The app's GitHub token is rejected (401), so in-app repo tools fail.

## 3. Owner steps still pending
1. New `GITHUB_TOKEN` in [Vercel environment settings](https://vercel.com/dead-bot/hybrid-ai-agent/settings/environment-variables), then redeploy.
2. [Delete the tokens](https://github.com/settings/personal-access-tokens) pasted in old chats.
3. Phone setup: `runner/README.md`, "Quick setup".
4. Optional: image keys (Cloudflare, Hugging Face), NVIDIA key.

## 4. Open work, in order
1. Play the generated team game by hand (does it start?).
2. Find why the Lead sometimes falls to slow models (Health page).
3. Redesign: chat messages, sidebar, Settings, Health, History.
4. Unbuilt: notification center, coding sessions, browser agent, delete dead code, final docs and release check.
5. Design pass 2. All detail and tick boxes: `claude/TODO.md`.

## 5. Known quirks
- Some `TODO.md` text is older than the current decisions; the "Standing decisions" in `claude/RULES.md` win.
- A team request is slow: up to four model calls before the Lead builds.
- Nothing has run on a real phone runner; terminal UI is simpler than the plan.
- Vercel desktop: use headless Chromium, install `python3.14-venv`, run long tests in the background.

## 6. Addresses
- Live: https://hybrid-ai-agent.vercel.app
- Repo: https://github.com/baddieangelasolos-bot/hybrid-ai-agent
- Vercel: team `dead-bot`, project `hybrid-ai-agent`
- Cloudflare Workers: `edith-durable` (storage)

## 7. Start prompt for a new chat
See `claude/START_PROMPT.md`.
