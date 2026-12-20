# PROMPTS (copy and paste)

## 1. Continue working (the short prompt for every new chat)
```
Repo: baddieangelasolos-bot/hybrid-ai-agent
GitHub token: <paste a fresh fine-grained token here>
Read the "claude" folder in the repo (start with claude/README.md) and start working. Reply only after you are done.
```
(Add the app password in the same message if you want browser tests: "App password: <it>". It is never stored.)

## 2. Before you switch chats (tell the OLD chat)
```
Update the claude folder in the repo now (handover, todo, rules, blueprint). Tell me when it is done and give me the one-line prompt for the new chat.
```

## 3. Rebuild from nothing (only if the repo is lost)
```
Repo: <new empty repo name>
GitHub token: <token>
Read claude/REBUILD.md (attached or in a backup copy of the claude folder) and rebuild EDITH from it.
```

## 4. Handy one-liners
- "Continue" / "Continue and do everything until you are finished": the assistant works through `claude/TODO.md` on its own.
- "What is blocked and what do you need from me?": the assistant reads the status block in `claude/TODO.md` and answers in plain words.
- "Show me where things stand": the assistant summarises `claude/HANDOVER.md` in 6 lines.
