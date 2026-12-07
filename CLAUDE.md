# START HERE (any AI assistant working on this repo)

Goal: change this repo while spending as little context as possible. Do NOT clone or scan the whole repo.
Repo: `baddieangelasolos-bot/hybrid-ai-agent` (default branch `main`). Vercel project: `hybrid-ai-agent`.

## Read order (stop as soon as you have enough)
1. This file.
2. `ARCHITECTURE.md` - what every file holds, how a chat request flows, and a "where to edit for X" table.
3. `TODO.md` (repo root) - only when asked to continue or fix work. Do ONE item at a time.
4. Only the specific source files the "where to edit" table names for the task.
(`skills/` is a library of agent skills copied from other projects. Never read it unless asked.)

## Reading cheaply (no clone)
- One file: GitHub connector `get_file_contents(owner, repo, path, ref)`.
- Part of a file: `curl -s https://raw.githubusercontent.com/baddieangelasolos-bot/hybrid-ai-agent/main/<path> | sed -n 'A,Bp'` (the sandbox can reach raw.githubusercontent.com).
- Find where something lives: GitHub connector `search_code`, or `grep -n` on the raw file.
- Large files, never `cat`: components/AppProviders.tsx 34K, components/ConnectorsDrawer.tsx 30K, lib/failover.ts 27K, lib/tools/github.ts 18K, components/MessageView.tsx 17K, app/(app)/settings/env/page.tsx 17K, app/(app)/settings/[section]/page.tsx 16K, lib/storage.ts 14K. Use `grep -n` for the function you need, then `sed -n`.
- Need a type-check or build: sparse clone only what you need (`git clone --depth 1 --filter=blob:none --sparse <url>`, then `git sparse-checkout set lib components app/api/chat "app/(app)"`), then install and run `npx tsc --noEmit`. Or skip the clone: push to a branch and read the Vercel preview build state (Vercel connector list_deployments, get_deployment, list_deployment_events).
- Keep tool output short: head, tail, grep -c, wc -l. Never paste a whole file back into the chat.

## Writing cheaply (every byte you push passes through your output)
- Prefer NEW small files plus a one-line hook in an existing file over rewriting a big file.
- 1 file: create_or_update_file (needs the blob sha from get_file_contents). 2+ files, no deletions: push_files (one commit).
- Deletions or very large batches: the Make bridge "Claude Control Bridge" (git trees API, one commit, supports deletes). Lessons: send stages of at most ~100 KB; the base tree is pinned by hash so a copy mistake fails with "422 Tree SHA does not exist" and changes nothing; copy part boundaries exactly; the last stage moves the branch ref.
- Before ANY push: `git ls-remote origin main`. main moved under a long push once; a pinned parent protected it. Never force-push.

## Pushing with a token (cheapest: costs no output tokens)
- If the owner gives a GitHub token, keep it only in a private temp file (`umask 077`, outside the repo), never print or commit it, and push with `git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)" push origin <branch>`. The GitHub connector's own login is read-only (403 on writes). Tell the owner to revoke the token afterwards.
- If you change `package.json` dependencies you MUST also run `npx pnpm@10 install --lockfile-only --ignore-scripts` and commit `pnpm-lock.yaml`; Vercel fails with ERR_PNPM_OUTDATED_LOCKFILE otherwise.
- Local checks that mirror Vercel: `npx tsc --noEmit`, then `APP_PASSWORD=x npx next build`.

## Working rules
- Work on a branch (fix/<topic> or restore/<topic>), open a PR, check the Vercel preview is READY, then merge. Production keeps serving the last green build when a build fails, but never rely on that.
- One TODO item per commit; tick it in TODO.md in the same commit.
- Do not edit the protected files listed in lib/security.ts (auth, security, settings, oauth, .github) without the owner's explicit yes.
- Secrets never go to a model, the browser, a log, or this repo.
- No tool may run arbitrary code or build shell commands from model input. lib/tools/code.ts and lib/tools/typescript.ts violate this and must stay disabled until fixed (see TODO).
- The owner writes by voice and is not a programmer: explain in plain words, ask only decisions that are really theirs, one question at a time.

## End of every session (keeps the next chat cheap)
- Update TODO.md (status of each item) and the "Known state" section of ARCHITECTURE.md with a few lines. Do not paste logs.
