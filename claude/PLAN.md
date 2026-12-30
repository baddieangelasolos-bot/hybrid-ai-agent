# PLAN: finishing the open work (2026-12-30)

Boxes in `claude/TODO.md` fall in three groups. Do group 1 in order, one commit each.

## 1. Can be built and tested here
1. [x] Settings: say what is stored where (T25).
2. [x] Sending a phone command retries only unreadable answers, three tries at most (T21).
3. [x] Coding Sessions: session count in the sidebar; patch download for new projects (T23).
4. [ ] Automatic chat summaries (T39): waits for the owner, a model summary costs free quota on every chat.
5. [x] Light + high contrast: main pages and settings pages checked; storage pill fixed (T04, T43).
6. [~] Free models: Google and Groq ids checked against provider pages on 2026-12-31, none shut down. Other providers not checked (T18).

## 2. Needs the owner (phone, account, key or a real chat)
Install test (T02), real-chat checks (T01, T03, T07), NVIDIA key (T19), Ollama (T20), phone runner and Edith Code (T26-T35), Cloudflare tunnel and skills Worker (T28, T41), new `GITHUB_TOKEN`.

## 3. Last
Docs, then the release gate (T44, T45), marking each line verified, not verified or blocked.
