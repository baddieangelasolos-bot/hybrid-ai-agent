# NOW: the live to-do list (every chat updates this file)

Keep it under 4 KB. Before starting an item mark it `[~]`; when it is tested and pushed mark it `[x]`, in the same commit as the code. At the next chat delete the `[x]` lines (they are recorded in `claude/CHANGELOG.md`). New requests from the owner go in here first. Long detail for old tasks: `claude/TODO.md` (read one section only, by `grep -n '^## T23' claude/TODO.md`).

## Build (no owner needed), in order
- [~] N12 Owner: finish everything in `claude/TODO.md`. Chat summaries done. Next: go through the unticked boxes section by section; build what needs no owner, move the rest to "Waiting"
- [~] N7 Redesign: sidebar grouped. Settings, Health and History reviewed and left as they are; wait for the owner to name a screen that looks wrong

## Waiting for the owner
- New `GITHUB_TOKEN` in Vercel, then redeploy (in-app repo tools fail with 401).
- Phone setup (`runner/README.md`): T26-T35 have never run on a phone.
- Play a generated team game by hand: in the last test it did not visibly start.
- PWA install test, a whiteboard-note chat, optional keys (NVIDIA, Cloudflare, Hugging Face), Local Brain (Ollama).
