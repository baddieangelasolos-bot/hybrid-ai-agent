# CLAUDE FOLDER: START HERE

Start with the START HERE block in [HANDOVER.md](HANDOVER.md), then RULES.md, then TODO.md.

This folder is the brain of the repo for any AI assistant (Claude or another). The owner starts every new chat with a short prompt (see `PROMPTS.md`), gives you the repo name and a GitHub token, and says "read the claude folder and start working". Do exactly what this file says.

Repo: `baddieangelasolos-bot/hybrid-ai-agent` (public, default branch `main`). App name: **EDITH**. Live: https://hybrid-ai-agent.vercel.app. Vercel project `hybrid-ai-agent`, team slug `dead-bot`.

## The files in this folder (what each is for)
| File | Read it when |
| --- | --- |
| `README.md` (this) | always, first |
| `RULES.md` | always, second. How the owner wants work done, security rules, git and deploy flow, testing rules, sandbox gotchas |
| `AUTONOMOUS.md` | always, third (short). How to keep working without asking, when you must stop, how to report |
| `HANDOVER.md` | always, fourth. Where things stand right now: what is live, what is done, what is blocked, what the owner must still do |
| `TODO.md` | to pick the next task. Read ONLY its top status block + progress board + the one task section you work on |
| `BLUEPRINT.md` | before editing code: request flow, "where to edit for X" table, providers, design system, env var names, file map |
| `PROMPTS.md` | the owner's short prompts (continue, update the claude folder, rebuild) |
| `REBUILD.md` | only if the repo is lost or must be recreated from nothing: a full rebuilding prompt |
| `plans/` | only when a TODO task's `Source:` line sends you there: the owner's three original plan files, word for word |
| `../runner/` | the phone runner (T26-T28), separate Node program with its own tests and README |
| `refresh.py` | run `python3 claude/refresh.py` to regenerate the automatic facts in `BLUEPRINT.md` |

## First actions in a new chat (do in this order)
1. Token: the owner gives a fine-grained GitHub token in chat. Put it in a private temp file outside the repo (`umask 077; printf '%s' '<token>' > /tmp/.ghtok`), verify: `curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $(cat /tmp/.ghtok)" https://api.github.com/repos/baddieangelasolos-bot/hybrid-ai-agent` must print 200. If it does not, stop and ask for a new token. Never write the token or the app password to the repo, a log, a file in the repo, or a memory note.
2. Clone: `git clone https://github.com/baddieangelasolos-bot/hybrid-ai-agent /tmp/repo`. If the clone fails: STOP and tell the owner "I could not clone the repo, please attach the zip", then wait.
3. Read `claude/RULES.md`, `claude/AUTONOMOUS.md`, `claude/HANDOVER.md`. Then `claude/TODO.md` (status block + board only).
4. `git log --oneline | head -5` and compare with the commit in `HANDOVER.md`. If `main` moved, read what changed (`git log <handover-sha>..origin/main --stat | head -40`) before editing.
5. `cd /tmp/repo && npx pnpm@10 install --frozen-lockfile --ignore-scripts` when you need to type-check, build or test.
6. Start working on the first unblocked task in `TODO.md`, following `AUTONOMOUS.md`. The app password for local browser tests: ask the owner once when you first need it.

## Keeping this folder alive (the owner relies on this)
Two duties, both mandatory:
- **After every finished task** (in the same commit): tick the box in the `TODO.md` progress board and task section, add one line to its SESSION LOG, and keep its "STATUS FOR THE NEXT CHAT" block true.
- **When the owner says "update the claude folder"** (or "update claude", "I want to switch chats", similar): do the full refresh below, push it through the normal flow, then tell the owner in 3 short lines: done, the commit sha, and the one-line prompt to start the new chat. Only then may they switch.

Full refresh checklist:
1. `HANDOVER.md`: new "as of" date and main commit sha, what is live, what changed this session, what is partly done and exactly what is left, blockers and open owner decisions, owner-side steps still pending, anything surprising you learned.
2. `TODO.md`: board boxes, task sections, status block, session log. Every box must be true.
3. `RULES.md`: add any new rule or preference the owner gave. Remove a rule only if the owner withdrew it.
4. `AUTONOMOUS.md`, `PROMPTS.md`, `REBUILD.md`: update only if the way of working, the prompts or the product spec changed.
5. `BLUEPRINT.md`: run `python3 claude/refresh.py`, then update the "Where to edit for X" table, "Known state" and the file map notes for any new module.
6. Check that no secret (token, password, API key value) is in any file you touched: `grep -rniE "github_pat_|ghp_|sk-[a-z0-9]{16}|password *[:=]" claude CLAUDE.md README.md | head`.
7. One batch commit, then the normal flow in `RULES.md` section 3 (branch, checks, preview READY, fast-forward `main`, production READY).
