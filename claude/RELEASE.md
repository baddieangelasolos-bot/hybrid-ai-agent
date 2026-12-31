# Release check, 2026-12-31 (T44, T45)

**Verified here (local build):** type check; unit tests (app and runner); build; browser smoke 42/42 and connectors; no known vulnerable production packages (`pnpm audit`); no key-shaped strings in tracked files; every API route checks the caller (`tests/route-auth.test.ts`); light theme on the main and settings pages.

**Fixed by this check:** `/api/knowledge/read` answered without a login. It now needs one.

**Not verified:** real-model chats for Coding Sessions and Browser Agent; Result preview with real files; Google Drive backup and restore; voice; image generation; install as an app; model ids outside Google and Groq; MCP against a real server.

**Blocked on the owner:** phone runner and Edith Code on a phone (T26-T35, part 2 acceptance); new `GITHUB_TOKEN` in Vercel; optional keys (NVIDIA, Cloudflare, Hugging Face); Ollama.

**Added after the check:** opt-in chat summaries (`/api/summarize`, needs login), not tried with a real model.
