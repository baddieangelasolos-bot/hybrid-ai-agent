# CLAUDE.md (pointer)

## DECISION 2026-12-26 (owner): ONE ASSISTANT, NO AGENTS
The owner removed the agent system: one chat does everything. This overrides every older line, plan or task that mentions choosing agents, the Lead handing work to specialists, custom agents or the agent pages.
How it works: every message uses the single `auto` entry in `lib/agents.ts` (name EDITH) with all everyday tools and one model order. `routeIntent` only sets how hard to think. GitHub/Vercel tools load once the chat is about the repo or deployment (keeps free models usable). Slash commands stay.


Any AI assistant working on this repo: **read `claude/README.md` first, then `claude/RULES.md`, `claude/AUTONOMOUS.md`, `claude/HANDOVER.md`.** Everything else (to-do list, blueprint, prompts, rebuilding prompt, original plans) lives in the `claude/` folder.

Essentials if you read nothing else:
- Repo `baddieangelasolos-bot/hybrid-ai-agent` (default branch `main`). Do not clone blindly or scan the whole repo: read only what the task needs.
- The owner gives a fine-grained GitHub token in chat; keep it only in a private temp file outside the repo; never write secrets anywhere.
- Working directly on `main` is allowed (owner said so on 2026-12-23): fetch `origin/main` first, test (tsc, `npm test` = unit + runner tests, build, browser tests), push, wait for CI and Vercel production READY. Never force-push or delete branches.
- Protected files (auth, security, settings route, oauth, `.github`): the owner said YES to `.github` and auth files when a task needs it (Q6); say what changed in the commit message.
- The phone runner (`runner/`) is the only allowed place that runs model-proposed commands (owner decision Q1 = yes, phone only, each action approved, never on Vercel). Nothing under `app/`, `lib/`, `components/` may spawn a process.
- Current job: T26-T35 (phone runner program). Read `claude/HANDOVER.md` section "The plan for T26-T35" for exactly what is done and what is next.
- Give the owner direct clickable links to the exact page whenever possible (permanent rule).
- Owner is not a programmer: plain words, one question at a time, reply only when done.
- After every task update `claude/TODO.md`; when the owner says "update the claude folder", do the full refresh in `claude/README.md`.
