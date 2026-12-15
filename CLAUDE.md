# START HERE (any AI assistant working on this repo)

Goal: change this repo while spending as little context as possible. Do NOT clone or scan the whole repo.
Repo: `baddieangelasolos-bot/hybrid-ai-agent` (public, default branch `main`). Vercel project: `hybrid-ai-agent`.

## Read order (stop as soon as you have enough)
1. This file.
2. `ARCHITECTURE.md` - request flow, "where to edit for X" table, providers, design system, file map.
3. `TODO.md` - only when asked to continue or fix work. Read ONLY its "PROGRESS BOARD" and the one task section you work on (`grep -n '^## T' TODO.md`, then `sed -n`). Do ONE item at a time. The full original plans are in `docs/plans/` (open them only when a task's `Source:` line sends you there).
4. Only the specific source files the table names for the task.

## Reading cheaply (no clone)
- One file: GitHub connector `get_file_contents`, or `curl -s https://raw.githubusercontent.com/baddieangelasolos-bot/hybrid-ai-agent/main/<path> | sed -n 'A,Bp'`.
- Find a symbol: GitHub connector `search_code`, or `grep -n` on the raw file.
- Big files, never `cat`: use `grep -n` then `sed -n`.
- Need a type-check or build: sparse clone (`git clone --depth 1 --filter=blob:none --sparse <url>`, `git sparse-checkout set lib components app`), then `npx tsc --noEmit` and `APP_PASSWORD=x npx next build`. Or push a branch and read the Vercel preview (`list_deployments`, `get_deployment`).
- Keep tool output short (`head`, `tail`, `grep -c`). Never paste whole files into the chat.

## Writing and pushing
- The GitHub connector login is read-only (403 on writes). The owner gives a fine-grained GitHub token in chat when a push is needed. Keep it only in a private temp file outside the repo (`umask 077`), never print it, never commit it (the repo is public: a committed token is revoked by GitHub at once), and push with `git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)" push origin <branch>`.
- IF THE TOKEN DOES NOT WORK (HTTP 401 on `https://api.github.com/user`): stop and ask the owner for a new fine-grained token (Contents: read and write on this repo). Do not look for another way around it.
- Without a token, a Make bridge scenario ("Claude Control Bridge") can push through the git trees API (one commit, supports deletes) but every changed byte must pass through your output: use it only for small changes.
- Work on a branch (`fix/<topic>`, `feat/<topic>`), check the Vercel preview is READY, then fast-forward or merge into `main`. Never force-push. Check `git ls-remote origin main` right before pushing: another session may have moved it.
- If you change `package.json` dependencies, run `npx pnpm@10 install --lockfile-only --ignore-scripts` and commit `pnpm-lock.yaml`, or Vercel fails with ERR_PNPM_OUTDATED_LOCKFILE.
- Background processes die when a shell command ends: start a server, test it and stop it inside one command. Never `pkill -f` a pattern that appears in your own command line.

## Rules
- Do not edit the protected files listed in `lib/security.ts` (auth, security, settings, oauth, `.github`) without the owner's explicit yes.
- Secrets never go to a model, the browser, a log or this repo.
- No tool may run arbitrary code or build shell commands from model input.
- The owner writes by voice and is not a programmer: plain words, ask only decisions that are really theirs, one question at a time.

## End of every session
Update `TODO.md` (status) and "Known state" in `ARCHITECTURE.md` with a few lines. Do not paste logs.
