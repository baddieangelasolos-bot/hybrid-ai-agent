# REBUILDING PROMPT (use only if the repo is lost or must be recreated from nothing)

Give the text between the lines to a fresh assistant together with an empty GitHub repo and a token. It describes WHAT to build; the working code lives in the repo history, so a backup of this repo is always better than rebuilding. Details of the current design: `BLUEPRINT.md`. Plans: `plans/`. Rules: `RULES.md`.

---
You are building **EDITH**, a private, installable (PWA) multi-agent AI assistant that runs entirely on free tiers (Vercel Hobby, free model APIs, no credit card, no paid plan anywhere).

## Stack
Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, Vercel AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/groq`, `@ai-sdk/openai-compatible`), zod 4, pnpm with a committed lockfile, Node >= 22. Deploy on Vercel (project `hybrid-ai-agent`). Serverless limits apply: read-only filesystem, chat route `maxDuration = 300`. User data lives in the browser (IndexedDB) with an optional Google Drive backup; shared server state uses Cloudflare D1 through a Worker.

## Product
1. **Login**: one password (`APP_PASSWORD`), signed session cookie, attempt throttling. Everything except the login page needs the session.
2. **Chat** (home): streaming answers, threads/history, attachments (images, PDFs), voice input (browser speech, Groq Whisper, Gemini audio fallback) and speech output, slash commands, incognito mode, regenerate, reply-to, tool-call cards, approval modal for risky tool calls. Welcome screen with starter tiles.
3. **Ten agents** (Lead Orchestrator, Coder, Self-Modifier, Researcher, Reasoner, Writer, Vision & Docs, Study Tutor, Image Studio, Quick) plus user-made custom agents. Auto mode routes each message to the right agent; for big requests the Lead works with a team (`askTeam`, shown as a team card).
4. **Failover chains** across free providers: Google AI Studio (Gemini/Gemma), Groq, Mistral (free Experiment plan), SambaNova, NVIDIA NIM (free developer key), DeepSeek (pay-as-you-go, last), Kilo Gateway and OpenRouter free models (no/own key), Experiential Labs, and **Local Brain** (the owner's own computer through a tunnel, asked first when switched on). Every model has a capability record (vision, docs, tools, context, free-tier note). Errors are classified (quota, auth, model gone, overloaded, network, timeout, billing, invalid); a failing model is benched for a while; the next model answers; live provider model lists prune dead ids. Each provider has an on/off switch.
5. **Health page**: per-provider accordion with ready/exhausted/needs-key states, a "Test (1 request)" button per model, Local Brain card, agents' current primary model, helper models, image generators, connected services. A failed test turns the row red.
6. **Whiteboard = memory**: notes tab (injected into every non-incognito chat) and facts tab. Facts have categories, source, date, optional expiry; saved by a browser-run tool only after write + read-back; secrets refused; only relevant facts are sent (max 12, 1800 chars).
7. **Connectors**: registry of GitHub, Vercel, Web search/reader, Make, n8n, Zapier (Catch Hook), custom webhooks, MCP servers, Google Drive; each with fields (env names), default permission Always/Ask/Blocked, per-connection on/off, two mode switches (Built-In, Zapier), `@` mention picker in the composer. The server enforces modes, switches and permissions and refuses disabled ids even if the model names them.
8. **Knowledge (RAG)**: paste/file/URL documents, paragraph chunking, free embeddings (Gemini, Mistral or NVIDIA, one per library), int8 vectors stored on the device, hybrid BM25 + cosine + reciprocal rank fusion + MMR search in the browser, top passages sent with the question and cited as [n].
9. **Research**: separate search (Tavily, SearXNG, Wikipedia fallback; cache, pacing, pause on failure) and page reading (Jina Reader then direct); login/paywall pages reported, never bypassed.
10. **Skills**: `skills/*.md` (name, description, tags + steps), `findSkills` tool picks the best 1-2; optional Cloudflare Worker (`workers/skills`) filters at the edge.
11. **Image generation** with verified outputs and ordered free generators; **Study Tutor** quiz/flashcard mode; **Self-Modifier** that can open pull requests on its own repo (always with approval).
12. **Settings**: appearance (theme, accent, Glass look, High contrast, reduce motion), agents and chat, voice, commands, custom agents, environment keys (written to Vercel via its API when allowed), profile, app/install.
13. **PWA**: manifest + procedural icons (`lib/png.ts`), service worker shell cache, install button.

## Design ("aperture")
Graphite surfaces, one signal-amber accent (alternatives selectable), Bricolage Grotesque / Geist / Geist Mono bundled locally via fontsource (no external font requests), glass depth layer (translucent cards with light edge, ambient glow, spring presses), persistent sidebar from 1024 px and drawer below, mobile first, `prefers-reduced-motion` and reduced-transparency honoured.

## Security rules
Secrets only in env vars; never to a model, browser, log or repo. All server calls to user/model-supplied URLs go through one safe-fetch (public hosts only, connection-time DNS check, checked redirects, size/time limits). Prompt Guard on web text; web text is untrusted data. Protected files list (auth, security, settings route, oauth, CI) needs explicit owner approval to change. No server-side execution of code or shell from model input. Mutating tools need approval unless the user set them to Always.

## Environment variable NAMES (values are set in Vercel)
`APP_PASSWORD`, `SESSION_SECRET` (or derived), Google/Groq/Mistral/SambaNova/NVIDIA/DeepSeek/OpenRouter/Experiential keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `SAMBANOVA_API_KEY`, `NVIDIA_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `EXPERIMENTAL_LAB_API_KEY`, `EXPERIMENTAL_LAB_BASE_URL`), `TAVILY_API_KEY`, `SEARXNG_URL`, `GITHUB_TOKEN`, `VERCEL_TOKEN`, `MAKE_WEBHOOK_URL`, `N8N_WEBHOOK_URL`, `ZAPIER_WEBHOOK_URL`, `LOCAL_BRAIN_URL`, `LOCAL_BRAIN_KEY`, `SKILLS_WORKER_URL`, `SKILLS_WORKER_KEY`, Cloudflare/Hugging Face image keys, Google OAuth ids for Drive. The authoritative current list is in `BLUEPRINT.md` section 8.

## Build order (each step: tests first, then code, then green build before the next)
1. Scaffold, login, shell/sidebar, design tokens. 2. Model registry + failover + health route. 3. Chat route + orchestrator (`ToolLoopAgent`) + tools. 4. Chat UI + storage. 5. Whiteboard/memory. 6. Connectors and permissions. 7. Research, skills, Knowledge. 8. Local Brain, provider switches, error classes. 9. Image, voice. 10. Settings, PWA. 11. Polish, docs, tests.

## Acceptance
`npx tsc --noEmit`, `pnpm test`, `next build` pass; Playwright smoke test passes on all pages at phone width; the chat reply is faked in browser tests. Plain-language README and `claude/` folder kept current.
---
