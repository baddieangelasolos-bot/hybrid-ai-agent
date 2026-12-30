# CLAUDE.md: start here (agent entry file for EDITH)

You are a new Claude taking over the EDITH repo (`baddieangelasolos-bot/hybrid-ai-agent`, public). This file and the folder `claude/` hold what you need.

## Boot sequence (keep it small: the chat's context is limited and costs the owner quota)
1. **Clone the repo** with the GitHub token the owner gave in the chat, sent as a header, never inside a URL or a file in the repo (recipe: `claude/AUTONOMOUS.md` section 1). If the clone fails, ask the owner for the zip (`https://github.com/baddieangelasolos-bot/hybrid-ai-agent/archive/refs/heads/main.zip`).
2. Read **only** `claude/NOW.md` (the to-do list) and `claude/RULES.md`. If `claude/NEXT_TASK.md` exists, do it first, then delete it.
3. Pick the item (the owner's request, else the first open one in NOW). Find its files in the table at the top of `claude/MAP.md`.
4. Work, test, push, tick `claude/NOW.md`. Then take the next item.

## Saving context (always)
- Never read the whole repo, `claude/TODO.md`, `claude/BLUEPRINT.md` or all of `claude/MAP.md`. Use `grep -n`, then `sed -n 'a,bp'`.
- Do not `cat` a file over 200 lines; print the part you need. Cut long output (`| head`, `| tail`, `| cut -c1-150`).
- Test and build output: show only the pass/fail lines. Never print lockfiles, minified files or screenshots you do not need.
- Read other `claude/` files only when the task needs them: `AUTONOMOUS.md` (recipes), `HANDOVER.md` (state, addresses), `HOW_CLAUDE_WORKS.md` (method).
- Navigate with `claude/MAP.md`; drop finished, unrelated work from mind and output (owner, 2026-12-31).
- Commit after each finished item; **push everything together** (owner, 2026-12-29: each push is a deployment). Push early only if the chat may end.

## What you must keep doing
- Obey `claude/RULES.md`. Every new instruction or correction from the owner is a standing rule: add it there.
- Test the live app yourself; never ask the owner to check what you can check. Push only tested work, then verify it deployed.
- Never write the app password, tokens or keys into the repo (it is public).
- Change the docs (`README.md`, `claude/`) in the same commit as the code they describe.
- Give direct clickable links for every manual step.
- **"I wanna migrate" means stop at once** and run `claude/UPDATE_PROTOCOL.md`.

## The files
| File | What it is |
|---|---|
| `claude/NOW.md` | The short to-do list: read it first, tick it as you work |
| `claude/MAP.md` | Which file to open for which job, and every code file in one line |
| `claude/NEXT_TASK.md` | Unfinished work handed to the next chat, with its prompt |
| `claude/RULES.md` | Standing rules: the owner's, safety, git, testing, code |
| `claude/HANDOVER.md` | Current state, open work, owner steps, known quirks, addresses |
| `claude/AUTONOMOUS.md` | Recipes to work alone: clone, test, push, verify, live test |
| `claude/HOW_CLAUDE_WORKS.md` | Method, tools, how to verify, how to answer |
| `claude/BLUEPRINT.md` | Map of the repo and "where to edit for X" |
| `claude/TODO.md` | Detail and history of the big tasks (never read whole) |
| `claude/IDEAS.md` | Suggestions backlog |
| `claude/CHANGELOG.md` | Dated list of what changed |
| `claude/SECRETS_MAP.md` | Which secret lives where (names only) |
| `claude/START_PROMPT.md` | The short prompt for a new chat |
| `claude/UPDATE_PROTOCOL.md` | Steps for "update the claude folder" |
| `claude/REBUILD_PROMPT.md` | Rebuilds the project if the repo were lost |
| `claude/plans/` | The owner's original plan files |
| `claude/tools/check_claude.py` | Self-check: required files, no secrets, named paths exist |
| `claude/tools/screenshot.py` | Phone-size screenshots of a local build |
| `claude/tools/map.py` | Rewrites the file list in the map |
| `claude/tools/refresh.py` | Refreshes the automatic facts in the blueprint |

## The owner in one paragraph
Not a programmer. Uses an Android phone, time zone GMT+6, often dictates by voice. Wants short answers in plain words, numbered steps only when a step really needs them, and wants you to do almost everything yourself. Wants the app professional, creative and free to run.
