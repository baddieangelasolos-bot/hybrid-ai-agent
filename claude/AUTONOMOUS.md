# Autonomous mode: how to work on your own

The owner usually says "continue", "do everything until you are finished", "reply only after you are done". That means: run the TODO list yourself, in order, without pausing.

## 1. Token and git
```bash
TOKEN='<token from the owner, only in this shell>'
H="Authorization: Basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)"
git -c http.extraHeader="$H" clone https://github.com/baddieangelasolos-bot/hybrid-ai-agent
git -c http.extraHeader="$H" fetch origin main      # before committing
git -c http.extraHeader="$H" push origin HEAD:main
```

## 2. Test, push, verify
```bash
npx -y pnpm@10 install --frozen-lockfile --ignore-scripts
npx tsc --noEmit && npm test && APP_PASSWORD=x npx next build && git checkout tsconfig.json
python3 claude/tools/check_claude.py
```
Browser tests: `e2e/smoke.py`, `e2e/connectors.py` against `next start -p 3100`, started with a local test password of 8 or more characters (a short one is refused). Screenshots: `claude/tools/screenshot.py`. After pushing, check that CI and the Vercel deployment of that commit succeeded.

## 3. Test the live app
`EDITH_PASSWORD=... python3 e2e/live.py "message"`. If this sandbox cannot resolve the address, use a Vercel Sandbox desktop (only when needed, it costs the owner's quota; close it afterwards).

## The loop (one task at a time)
1. Open `claude/TODO.md`: read the status block and progress board. Pick the first task that is NOT done and NOT blocked. (If every free task is done, go to "When nothing is left" below.)
2. Read only that task's section (`grep -n '^## T' claude/TODO.md`, then `sed -n 'A,Bp'`) and the matching row in `claude/BLUEPRINT.md` ("Where to edit for X"). Open only the source files you need.
3. Start from fresh `origin/main` (`claude/RULES.md` section 3). Write the failing test first, then the code. Keep outputs short.
4. Run the checks (tsc, unit, build, browser tests). Look at screenshots for visible changes.
5. Update `claude/TODO.md` in the same commit: tick boxes (only what you verified), add one SESSION LOG line, keep the status block true; add "Not tested" notes honestly.
6. Commit, push to `main`, confirm CI and production are READY.
7. Next task. Do not report between tasks.

## Rulings, not stalls
Conflicts, unclear plan lines, small design choices: decide, and record `Ruling: <what> - <why> - <what it costs if wrong>` in the task section of `TODO.md`. The owner's plan files in `claude/plans/` are the spec; `TODO.md` is their argument. Deviating without a recorded ruling is a secret decision.

## The only reasons to stop and ask the owner
1. An irreversible or destructive action (deleting data, branches, force-push).
2. A security-sensitive action (protected files, auth, secrets, allowing code execution).
3. A side effect outside the repo that needs the owner's accounts or money (Cloudflare, a paid plan, a card, new accounts).
4. A plan so broken that every path is a guess.
Everything else: decide and go on. When blocked on the owner, mark the task blocked in `TODO.md`, ask ONE plain question at the very end of your report, and continue with the next free task.

## Context hygiene
- Never read the whole chat history or the whole repo. Read only what the current task needs.
- Cap tool output (`head`, `tail`, `cut -c1-160`, `grep -c`). No file dumps in the chat.
- Prefer one tool call that does several things (edit, test, build) over many small ones, but keep each command's output small.
- Do not re-do finished tasks after a context reset: trust `TODO.md` + `git log` over your memory.

## Sub-agents
These chats have no sub-agent tool. If the owner invokes a skill that needs one (for example `superpowers:subagent-driven-development`), say so in one line and follow the inline route (`executing-plans`): you are the implementer, `TODO.md` is the ledger, tests are the per-task gate. Never pretend a sub-agent ran.

## When you are interrupted by a "say what you are doing" reminder
Say in a few words what you are doing, then continue the same work.

## When nothing is left
Free tasks done and the rest blocked: write the final report (below), list exactly what you need from the owner, and stop.

## The report (only when finished or blocked, short, plain words)
- What is done and live (names, not commit hashes unless asked).
- What you could NOT test and why.
- What you need from the owner, as ONE question or a short numbered list of owner-side steps.
- Never paste logs. Never claim live behaviour you only saw locally.
