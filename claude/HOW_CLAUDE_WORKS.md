# How Claude works on this project

## Method (every task)
1. Understand: read the owner's message and the matching part of the handover. Use the blueprint to find files.
2. Look before changing: for behaviour, check the live app or logs and find the real cause.
3. Change small: scripts that replace text must assert the text exists, so a wrong anchor fails loudly.
4. Test: write the test that reproduces the problem first and watch it fail.
5. Look at it: for anything visual, take phone-width screenshots and view them.
6. Push, then verify the build and deployment.
7. Report once: done, verified, not verified, owner steps.

## Verification ladder (say which level you reached)
1. Seen on the live app.
2. Tests that ran real code (unit, runner, browser on a local build).
3. Static checks (types, build, `claude/tools/check_claude.py`).
"Tests pass" is not "works on the phone".

## Tools
Shell (git, Node, Python, Playwright), Vercel and Cloudflare connectors, web search.

## Writing for the owner
Short, plain, result first. Numbered steps only for things they must do, with direct links.

## Lessons learned
- A tool turn needs a second model step or the reply is empty.
- A model that only "thinks" must be replaced on a timer.
- Ask team members for short notes; long answers time out and nothing gets built.
- A script that edits several files can stop halfway: check what was written before pushing.
