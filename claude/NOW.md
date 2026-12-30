# NOW: the live to-do list (every chat updates this file)

Keep it under 4 KB. Before starting an item mark it `[~]`; when it is tested and pushed mark it `[x]`, in the same commit as the code. At the next chat delete the `[x]` lines (they are recorded in `claude/CHANGELOG.md`). New requests from the owner go in here first. Long detail for old tasks: `claude/TODO.md` (read one section only, by `grep -n '^## T23' claude/TODO.md`).

## Build (no owner needed), in order
- [x] N1 Notification center + unread badge (T24); quiet hours; no server push (pop-ups only while EDITH is open)
- [x] N2 Coding Sessions page (T23): goal, stage, files, commits, report. Deployment is not tracked; not tried with a real model
- [x] N3 Browser Agent page, read-only (T37): links, tables, find, summarise. Not tried on a real website (sandbox has no open internet)
- [x] N4 MCP uses safeFetch; transcribe and Health "Test" obey the provider switch (not tried against a real MCP server)
- [x] N5 Dead code removed; README and map updated
- [x] N6 Lead fallback: a fast model (Gemini Flash-Lite) now comes before slow Gemma. Cause read from the code, not from live logs: check the Health page if it is still slow
- [~] N7 Redesign: sidebar grouped. Settings, Health and History reviewed and left as they are; wait for the owner to name a screen that looks wrong

- [x] N8 From owner screenshots (2026-12-30): Coder stays out of the repo for new projects; Coding Sessions dashboard; Phone tasks header; Browser Agent moved under Agents. Not tried with a real model

- [x] N9 Coding session control panel (claude/PLAN.md). Result tab not tried with real files

- [x] N10 claude/PLAN.md group 1 done except chat summaries (owner decision) and non-Google, non-Groq model ids

## Waiting for the owner
- New `GITHUB_TOKEN` in Vercel, then redeploy (in-app repo tools fail with 401).
- Phone setup (`runner/README.md`): T26-T35 have never run on a phone.
- Play a generated team game by hand: in the last test it did not visibly start.
- PWA install test, a whiteboard-note chat, optional keys (NVIDIA, Cloudflare, Hugging Face), Local Brain (Ollama).
