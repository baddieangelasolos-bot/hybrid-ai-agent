---
name: git-workflow
description: Safe git steps for a change: branch, small commits, check, push, never force-push
tags: git, github, commit, branch, push, merge, pull request, pr, rebase, repository, code
---
1. Work on a new branch, never directly on main. Start from the latest main.
2. Check the diff before committing: no secrets, no unrelated files, no build output.
3. Commit with a clear message (what and why). One logical change per commit.
4. Run the type-check, tests and build before pushing. Report real results.
5. Never force-push or delete branches without an explicit yes. Never rewrite shared history.
6. After merging, confirm the deployment status from the platform, not from the push alone.
