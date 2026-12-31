# Hybrid AI Agent

A private, installable (PWA) AI assistant that runs on Vercel's free tier. A Lead assistant does everyday work itself and brings in a team of specialist agents for big requests.

**Pages:** Chat, History (search, pin, branches), Agents (fallback chains), Health (free model/quota status), Settings (light/dark, accent, voice, privacy, data, install). Every message has a 3-dot menu: edit, retry (or retry with another model), branch, copy, read aloud, delete. Incognito chats are never saved.

## What is inside

| Area | What it does |
| --- | --- |
| `app/api/chat` | Streams the agent (AI SDK 7 `ToolLoopAgent`, max 8 steps, 300s window) |
| `lib/models.ts`, `lib/agents.ts` | Every model and each agent's ordered fallback chain (edit here to reorder) |
| `lib/failover.ts` | Quota ledger, first-token timeout, empty-reply detection, per-model thinking level, token-limit aware chain building |
| `lib/router.ts` | Free instant intent routing: only decides how hard the one assistant thinks |
| `app/api/health/models` | Zero-token health check (reads provider model lists only) |
| `app/api/transcribe` | Voice and audio files: Groq Whisper, Gemini fallback |
| `lib/tools/*` | GitHub (read + approved commits), Vercel (build logs, redeploy), web search/read, webhooks |
| `lib/security.ts` | Code-level guard: protected files, no auth removal, SSRF-safe webhooks, secret redaction |
| `lib/sdk/*` | Hybrid SDK bridges: workflow graph (checkpoints, interrupts, rewind), guardrails and permission hooks, validated output with retries, Python worker client, Delegate tool, and the registry of the 11 SDKs with licenses and decisions |
| `lib/storage.ts` + `lib/drive.ts` | Google Drive first, IndexedDB fallback, self-healing sync queue |
| `components/ConnectorsDrawer.tsx` | Connector marketplace, OAuth/token prompts, custom connectors |

## Deploy

1. Import this repo in Vercel (Framework: Next.js, Node 22+).
2. Add the environment variables below (Project -> Settings -> Environment Variables).
3. Redeploy and open the site. Sign in with `APP_PASSWORD`.

## Environment variables

| Name | Required | Notes |
| --- | --- | --- |
| `APP_PASSWORD` | yes | At least 8 characters. Protects every route. |
| `GROQ_API_KEY` | one of Groq/Gemini | console.groq.com -> API Keys (free) |
| `GEMINI_API_KEY` | one of Groq/Gemini | aistudio.google.com -> Get API key (free tier). Needed for image input. |
| `GITHUB_TOKEN` | for self-editing | Fine-grained token, this repo only, Contents: Read and write |
| `GITHUB_REPO` | for self-editing | `owner/name` |
| `GITHUB_BRANCH` | optional | Defaults to `main`. Use another branch to get Vercel preview builds first. |
| `VERCEL_TOKEN` | for build checks and in-app secrets | vercel.com/account/tokens |
| `VERCEL_TEAM_ID` | team projects | `team_...` |
| `VERCEL_DEPLOY_HOOK_URL` | optional | Otherwise the app redeploys through the API |
| `OPENROUTER_API_KEY` | optional | Third fallback model (free `:free` models) |
| `TAVILY_API_KEY` | optional | Web search (free plan) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Drive sync | OAuth client (Web application) |
| `GOOGLE_REFRESH_TOKEN` | for Drive sync | Created by the Connect button, saved to Vercel automatically |
| `GOOGLE_DRIVE_FOLDER_NAME` | optional | Defaults to `Hybrid AI Agent - App Data` |
| `MAKE_WEBHOOK_URL`, `N8N_WEBHOOK_URL` | optional | Automation connectors |

`VERCEL_PROJECT_ID` and `VERCEL_DEPLOYMENT_ID` are provided by Vercel automatically.

### Other optional names

| Name | What it does |
|---|---|
| `APP_URL` | Fixed public address of the app, used when building links |
| `KILO_API_KEY` | Key for the Kilo provider |
| `OPENROUTER_MODEL` | Replaces the default OpenRouter model id |
| `POLLINATIONS_TOKEN` | Token for image generation |
| `MCP_ALLOW_PRIVATE_URLS` | `1` allows private MCP addresses, never on Vercel |
| `SELFMOD_GITHUB_REPO`, `SELFMOD_GITHUB_BRANCH`, `SELFMOD_GITHUB_TOKEN` | Repository the Self-Modifier works on |
| `SELFMOD_VERCEL_TOKEN`, `SELFMOD_VERCEL_TEAM_ID` | Vercel access for the Self-Modifier |
| `SKILLS_WORKER_URL`, `SKILLS_WORKER_KEY` | Cloudflare Worker that filters skills |

## Google Drive sync (optional)

1. Google Cloud Console -> create a project -> enable the Google Drive API.
2. OAuth consent screen -> External -> add the scope `.../auth/drive.file` -> **Publish app** (otherwise refresh tokens expire after 7 days).
3. Credentials -> OAuth client ID -> Web application -> Authorized redirect URI: `https://YOUR-DOMAIN/api/oauth/google/callback`.
4. Put the Client ID and Secret in Vercel, redeploy, then open Connectors -> Google Drive -> Authorize.

The app only sees files it created (`drive.file` scope), so it makes its own folder. If Drive is unreachable or full it keeps working in Local Backup Mode and syncs the queue when Drive returns.

## Safety model

- Every API route requires the signed session cookie (`requireAuth`).
- Pushing to GitHub and redeploying always need your approval; connector permissions can only be made stricter than the server default.
- The agent cannot change `lib/auth.ts`, `lib/security.ts`, `app/api/auth`, `app/api/settings`, `app/api/oauth` or `.github`, and every new API route must call `requireAuth`.
- `/env NAME=value` in the chat saves a variable straight to Vercel and never reaches any AI model or chat history.
- Web content is treated as untrusted data.

## Local development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```


## v16 extras

| Name | Required | Notes |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN` | for best free images | Workers AI (FLUX.1 schnell, SDXL Lightning). Free daily allowance. |
| `HF_TOKEN` | optional | Hugging Face image fallback (free token) |
| `AGENT_PRIMARY_GEMINI` / `AGENT_PRIMARY_GROQ` | no | Replace the first model of the model order |

Install on a phone: open the site in Chrome, menu > Add to Home screen (iPhone: Share > Add to Home Screen).
Voice typing uses the browser speech engine by default; switch to Whisper (Groq) in Settings for better Bangla accuracy.

## December 2026 upgrade (EDITH)

The app is called EDITH. The full plan and everything an assistant needs is in the `claude/` folder (start with `CLAUDE.md`; to-do list in `claude/TODO.md`, original plans in `claude/plans/`).

### More model providers (all optional, free tiers)

| Name | Notes |
| --- | --- |
| `MISTRAL_API_KEY` | Mistral La Plateforme, free Experiment plan. Models are checked against your key's live list. |
| `SAMBANOVA_API_KEY` | SambaNova Cloud free tier. |
| `NVIDIA_API_KEY` | Free developer key from build.nvidia.com (no card, about 40 requests/min). Nemotron and Llama models; the live list decides which work. |
| `EXPERIMENTAL_LAB_API_KEY`, `EXPERIMENTAL_LAB_BASE_URL` | Experiential Labs (OpenAI-compatible). Some models ask for a card: those are removed. |
| `DEEPSEEK_API_KEY` | Pay-as-you-go, last in every chain. Switch it off on the Health page if you do not want it. |

Every provider has an on/off switch on the Health page (Settings > saved with your other settings). A switched-off provider is never used. A model that answers "insufficient balance" or "add a card" is benched for 6 hours.

### Connectors Mode

- Type `@` in the chat box to pick a connection (GitHub, Vercel, Web, Make, n8n, Zapier, your custom webhooks). EDITH is told which one you meant. Without `@` it still picks enabled connections by itself.
- Connectors drawer: **Built-In Connectors Mode** and **Zapier Mode** switches (both on: both usable; one off: that group is blocked; both off: no connections), an on/off switch per connection (keys stay saved), and the Always / Ask / Blocked permission. The server enforces all of it.
- `ZAPIER_WEBHOOK_URL`: a Zapier "Catch Hook" URL.

### Local Brain (your own computer)

`LOCAL_BRAIN_URL` (public https tunnel address of an OpenAI-compatible server such as Ollama, ending in `/v1`) and optional `LOCAL_BRAIN_KEY`. Health > Local Brain switch: OFF = your computer is never contacted; ON = the local models you list are asked first and EDITH falls back to the cloud models by itself when the computer is offline. Quick tunnel: `cloudflared tunnel --url http://localhost:11434 --http-host-header="localhost:11434"`.

### Research

Web search tries Tavily (`TAVILY_API_KEY`), then your SearXNG (`SEARXNG_URL`), then Wikipedia (no key). Page reading uses Jina Reader, then a direct read. Pages behind a login or paywall are reported, never bypassed. If every source fails EDITH says research is unavailable.

### Memory

Facts have categories (preference, about you, project, decision, summary, temporary), a source and a date. Temporary notes expire after 24 hours. A fact is reported as saved only after it was written and read back. Secrets are never stored. Only the facts relevant to your message are sent with it (at most 12, 1800 characters).

### Tests

`pnpm test` runs the unit tests (`tests/`, no network except three safe-fetch checks). Browser tests (`e2e/*.py`, Playwright) need a local server: `APP_PASSWORD=x npx next build && APP_PASSWORD=x npx next start -p 3100`, then `APP_PASSWORD=x python3 e2e/smoke.py` (also `provider-switch.py`, `memory-save.py`, `connectors.py`, `local-brain.py`). The chat reply is faked in those tests, so no model key is needed.

### Knowledge (your documents)

Sidebar > Knowledge: paste text, add a text file or a web page. EDITH searches them for every answer and cites the passages it used ([1], [2]). Search is keywords plus meaning (free embeddings from `GEMINI_API_KEY`, else `MISTRAL_API_KEY`, else `NVIDIA_API_KEY`; with none, keywords only). Documents stay on your device and your Drive backup. Optional skills: `skills/` folder and `workers/skills/` (Cloudflare Worker, see its README).

### Notifications, Coding Sessions, Browser Agent
- **Notifications**: finished, failed and waiting phone tasks, and replies that ended while EDITH was in the background. Kept on this device. Pop-ups need your permission and only work while EDITH is open; there is no server push.
- **Coding Sessions**: a chat with a goal. Shows its files, commands and commits and exports a report. Deployment is not tracked.
- **Chat summaries** (off by default, Settings > Privacy and memory): saves a short note when you leave a chat.
- **Browser Agent**: reads public web pages (text, links, tables, find). It never clicks, types, signs in or buys.

## Using the app

- **Phone tasks**: EDITH can ask to run a command on your own phone. Nothing runs until you approve it on the task card. Finished tasks can be dismissed on that device; failed or cancelled ones can be retried, which asks for approval again. Needs the runner: see `runner/README.md`.
- **Coding Sessions**: a chat with a goal. The page shows its plan steps, files and commits; you can search, filter by stage, export a report and, for new projects, a patch.
- **Browser Agent**: opens and reads public web pages. It does not send forms, buy or log in.
- **Backup**: export your chats and memory from Settings. Restoring never overwrites a chat; a different copy is added beside it.
- **Rollback**: in Vercel, open Deployments, pick the last good one and choose Promote to Production. This changes the code only, not stored data.

## Testing
- `npm test`: unit and phone-runner tests.
- `e2e/smoke.py`, `e2e/connectors.py`: browser tests against a local build.
- `EDITH_PASSWORD=... python3 e2e/live.py "message"`: uses the live app.
