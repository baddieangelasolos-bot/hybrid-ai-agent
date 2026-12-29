# Update protocol: "update the claude folder" or "I wanna migrate"

Stop other work. Collect facts from the repo and live systems, not from memory of the chat.
1. `git log --oneline -30` and `git status`; push only work that passes its tests, and note what is unfinished.
2. Update `claude/NOW.md` (the to-do list), run `python3 claude/tools/map.py`, update `claude/HANDOVER.md` (date, state, owner steps, open work, quirks), `claude/RULES.md` (new rules), `claude/TODO.md` (tick only verified boxes), `claude/CHANGELOG.md` (one dated entry), `claude/IDEAS.md`, `claude/BLUEPRINT.md` (run `python3 claude/tools/refresh.py`), `claude/SECRETS_MAP.md` if names changed, and `README.md`.
3. `python3 claude/tools/check_claude.py` must print OK.
4. One commit, push, check that the deployment succeeded.
5. Tell the owner: done, the commit, the prompt from `claude/START_PROMPT.md`, pending owner steps, and to delete pasted tokens.
