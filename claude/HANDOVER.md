# Handover (living file: refresh it with `claude/UPDATE_PROTOCOL.md`)

**Last updated: 2026-12-31** (chat migration).

## 1. What EDITH is
- A personal AI assistant web app used from an Android phone: chat, a team of agents, code with live preview, web research, study help, pictures, memory, phone tasks.
- Next.js on Vercel. Storage: Cloudflare D1 through a Worker (`workers/durable-kv/`) and Google Drive. Models: free tiers with automatic fallback (`lib/failover.ts`).
- The phone runner (`runner/`) executes approved commands on the owner's phone only.

## 2. State
- Deploys from `main` are green. Release check: `claude/RELEASE.md`.
- Built 2026-12-30/31: Notifications, Coding Sessions with a control panel (`claude/PLAN.md`), Browser Agent (under Agents), opt-in chat summaries. None of these tried with a real model.
- Team request verified live 2026-12-29. Do not repeat it. The generated game did not visibly start: try it by hand before calling it a bug.
- The app's GitHub token is rejected (401), so in-app repo tools fail.
- Owner's last order: finish everything in the to-do list, one item at a time, keeping the context small (`claude/RULES.md`, "Way of working").

## 3. Owner steps still pending
1. New `GITHUB_TOKEN` in [Vercel environment settings](https://vercel.com/dead-bot/hybrid-ai-agent/settings/environment-variables), then redeploy.
2. [Delete the tokens](https://github.com/settings/personal-access-tokens) pasted in old chats.
3. Phone setup: `runner/README.md`, "Quick setup".
4. Optional: image keys (Cloudflare, Hugging Face), NVIDIA key.

## 4. Open work
The live list is `claude/NOW.md`.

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
