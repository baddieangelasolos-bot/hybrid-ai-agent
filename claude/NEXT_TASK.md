# Next task for the new chat (written 2026-12-29, when the owner migrated)

## Paste this as the first message
```
Repo: baddieangelasolos-bot/hybrid-ai-agent
GitHub token: <paste a new token here>
Clone the repo, read CLAUDE.md, then claude/NEXT_TASK.md, and finish it. Reply only after you are done.
```

## Part A: finish the claude folder rebuild
The owner's request: "Make the claude folder like this for this edith repo. Take inspiration from this repo's claude folder", meaning the private `deadbot` repo. Its layout: `CLAUDE.md` entry file (boot sequence, duties, file table, owner paragraph) and in `claude/`: RULES, HANDOVER, AUTONOMOUS, HOW_CLAUDE_WORKS, BLUEPRINT, CHANGELOG, IDEAS, REBUILD_PROMPT, SECRETS_MAP, START_PROMPT, UPDATE_PROTOCOL, plus tools/ (self-check, screenshots). This repo is public: copy the shape only, never Dead Bot's content.

Done: the layout is built; `python3 claude/tools/check_claude.py` prints OK.

Left to do (none of this has been reviewed yet):
1. Fix `ARCHITECTURE.md` line 2: it still names the removed claude README (start at `CLAUDE.md`).
2. Read through `claude/RULES.md`, `claude/AUTONOMOUS.md`, `claude/BLUEPRINT.md`, `claude/REBUILD_PROMPT.md` and `claude/TODO.md` for stale or contradicting lines (old decisions, "current job T26-T35", old file names, repeated headings) and clean them.
3. Run `claude/tools/screenshot.py` once against a local build to prove it works (never run yet).
4. Consider running the self-check from `npm test` so it cannot rot.
5. Run `npm test`, push, check CI and the Vercel deployment, then tell the owner.

## Part B: then continue the app
Follow "Open work" in `claude/HANDOVER.md`. First item: test the team request live ("As a team, plan, build and review a spiderman game"): expect a team card, then a game with a Preview button. The fix (08393be, 8ea092f) has never been tried live.

## What the new chat needs that is NOT in this repo
- A new GitHub token from the owner (see `claude/START_PROMPT.md` for scopes).
- The app password: check memory (the owner asked for it to be remembered); otherwise ask.
- For live tests: `e2e/live.py`. If the sandbox cannot reach the app, a Vercel Sandbox desktop (team `dead-bot`; the owner must tap Approve; use only when needed and close it after).
