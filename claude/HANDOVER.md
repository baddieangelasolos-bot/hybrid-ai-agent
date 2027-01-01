# Handover (living file: refresh it with `claude/UPDATE_PROTOCOL.md`)

**Last updated: 2027-01-01**.

## 1. What EDITH is
- A personal AI assistant web app used from an Android phone: chat, a team of agents, code with live preview, web research, study help, pictures, memory, phone tasks.
- Next.js on Vercel. Storage: Cloudflare D1 through a Worker (`workers/durable-kv/`) and Google Drive. Models: free tiers with automatic fallback (`lib/failover.ts`).
- The phone runner (`runner/`) executes approved commands on the owner's phone only.

## 2. State
- Deploys from `main` are green. Release check: `claude/RELEASE.md`.
- Open work and owner steps: `claude/TODO.md`.
- Coding Sessions, Browser Agent and chat summaries are not tried with real models.

## 3. Known quirks
- A team request is slow: up to four model calls before the Lead builds.
- A generated team game did not visibly start in the last live test: try it by hand before calling it a bug.
- Vercel desktop: use headless Chromium, install `python3.14-venv`, run long tests in the background.

## 4. Addresses
- Live: https://hybrid-ai-agent.vercel.app
- Repo: https://github.com/baddieangelasolos-bot/hybrid-ai-agent
- Vercel: team `dead-bot`, project `hybrid-ai-agent`
- Cloudflare Workers: `edith-durable` (storage)

## 5. Start prompt for a new chat
See `claude/START_PROMPT.md`.
