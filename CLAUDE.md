# CLAUDE.md (pointer)

Any AI assistant working on this repo: **read `claude/README.md` first, then `claude/RULES.md`, `claude/AUTONOMOUS.md`, `claude/HANDOVER.md`.** Everything else (to-do list, blueprint, prompts, rebuilding prompt, original plans) lives in the `claude/` folder.

Essentials if you read nothing else:
- Repo `baddieangelasolos-bot/hybrid-ai-agent` (default branch `main`). Do not clone blindly or scan the whole repo: read only what the task needs.
- The owner gives a fine-grained GitHub token in chat; keep it only in a private temp file outside the repo; never write secrets anywhere.
- Branch from fresh `origin/main`, test (tsc, `pnpm test`, build, browser tests), wait for the Vercel preview to be READY, fast-forward `main`, confirm production. Never force-push or delete branches.
- Do not edit protected files (auth, security, settings route, oauth, `.github`) without the owner's explicit yes.
- Owner is not a programmer: plain words, one question at a time, reply only when done.
- After every task update `claude/TODO.md`; when the owner says "update the claude folder", do the full refresh in `claude/README.md`.
