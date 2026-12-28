# CLAUDE.md: start here (agent entry file for EDITH)

You are a new Claude taking over the EDITH repo (`baddieangelasolos-bot/hybrid-ai-agent`, public). This file and the folder `claude/` hold what you need. Read them, then work.

## Boot sequence (in order, at the start of a chat)
1. **Clone the repo** with the GitHub token the owner gave in the chat, sent as a header, never inside a URL or a file in the repo (recipe: `claude/AUTONOMOUS.md` section 1).
2. **If the clone fails: stop and ask the owner for the zip** (`https://github.com/baddieangelasolos-bot/hybrid-ai-agent/archive/refs/heads/main.zip`).
3. **If `claude/NEXT_TASK.md` exists, that is your first job** (delete it when finished). **Read in this order**: `claude/RULES.md`, `claude/HANDOVER.md`, `claude/AUTONOMOUS.md`, `claude/HOW_CLAUDE_WORKS.md`. Open only the parts of `claude/BLUEPRINT.md` you need.
4. **Self-check**: `python3 claude/tools/check_claude.py` must print OK.
5. **One short look at the live state** (latest Vercel deployment).
6. **Continue** from "Open work" in `claude/HANDOVER.md`, or do what the owner asks.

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
| `claude/NEXT_TASK.md` | Unfinished work handed to the next chat, with its prompt |
| `claude/RULES.md` | Standing rules: the owner's, safety, git, testing, code |
| `claude/HANDOVER.md` | Current state, open work, owner steps, known quirks, addresses |
| `claude/AUTONOMOUS.md` | Recipes to work alone: clone, test, push, verify, live test |
| `claude/HOW_CLAUDE_WORKS.md` | Method, tools, how to verify, how to answer |
| `claude/BLUEPRINT.md` | Map of the repo and "where to edit for X" |
| `claude/TODO.md` | The big task list with tick boxes |
| `claude/IDEAS.md` | Suggestions backlog |
| `claude/CHANGELOG.md` | Dated list of what changed |
| `claude/SECRETS_MAP.md` | Which secret lives where (names only) |
| `claude/START_PROMPT.md` | The short prompt for a new chat |
| `claude/UPDATE_PROTOCOL.md` | Steps for "update the claude folder" |
| `claude/REBUILD_PROMPT.md` | Rebuilds the project if the repo were lost |
| `claude/plans/` | The owner's original plan files |
| `claude/tools/check_claude.py` | Self-check: required files, no secrets, named paths exist |
| `claude/tools/screenshot.py` | Phone-size screenshots of a local build |
| `claude/tools/refresh.py` | Refreshes the automatic facts in the blueprint |

## The owner in one paragraph
Not a programmer. Uses an Android phone, time zone GMT+6, often dictates by voice. Wants short answers in plain words, numbered steps only when a step really needs them, and wants you to do almost everything yourself. Wants the app professional, creative and free to run.
