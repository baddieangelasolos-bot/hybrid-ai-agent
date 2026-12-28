# CLAUDE.md (pointer)

New session: read the START HERE block in `claude/HANDOVER.md`. Test the live app yourself (`e2e/live.py`); never commit secrets.

## DECISION 2026-12-27 (owner): AGENTS ARE BACK, AS A TEAM
This replaces the 2026-12-26 "one assistant, no agents" decision (text about it below is history).
The Lead (Auto) has the everyday tools itself and can call `askTeam` (`lib/sdk/team.ts`): up to 4 specialists, "relay" (each reads earlier work) or "parallel". Picking one agent by hand, custom agents and the Agents page are back.
Also wanted: a continually improved, professional interface. New layer: `app/styles/polish.css`; design skills in `skills/ui-design.md` and `skills/web-interface.md`.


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
