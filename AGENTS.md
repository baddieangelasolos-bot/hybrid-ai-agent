# hybrid-ai-agent AGENTS.md

## Commands
- `pnpm dev` — start dev server (Next.js 16)
- `pnpm build` — production build
- `pnpm typecheck` — `tsc --noEmit`
- `pnpm test` — vitest run (unit tests in `lib/**/*.test.ts`, `app/**/*.test.ts`)
- `pnpm test:watch` — vitest watch mode
- `pnpm test:coverage` — vitest with coverage (thresholds: 50% lines/functions/branches/statements)

## Key Architecture
- **Next.js 16 App Router** — `app/` directory with `(app)` route group
- **Vercel AI SDK v7** — streaming, tools, model providers
- **Free-tier multi-provider failover** — Groq, Gemini, Kilo Gateway, OpenRouter, SambaNova
- **Edge/Node runtimes** — API routes use `export const runtime = 'nodejs'`

## Critical Patterns
- **All API routes must call `requireAuth(req)`** — auth gate in `lib/auth.ts`
- **`requireAuth` is now async** — use `const denied = await requireAuth(req); if (denied) return denied;`
- **Tools use `tool()` from `ai` with `inputSchema: z.object({...})`** — never `parameters`
- **Outbound HTTP must use `safeFetch()` from `lib/security.ts`** — SSRF protection, allowlists, timeouts
- **Provider health unified in `lib/failover.ts:getProviderHealth()`** — single source of truth

## Environment Variables
Required for full functionality:
- `APP_PASSWORD` (min 8 chars) — session auth
- `GROQ_API_KEY` — Groq models
- `GEMINI_API_KEY` — Google AI Studio models
- `KILO_API_KEY` — Kilo Gateway (optional, falls back to keyless)
- `OPENROUTER_API_KEY` — OpenRouter models (optional)
- `SAMBANOVA_API_KEY` — SambaNova models (optional)
- `TAVILY_API_KEY` — web search
- `VERCEL_KV_URL` — auth rate limiting persistence (optional, falls back to in-memory)

## Testing
- Tests in `lib/**/*.test.ts` — vitest + jsdom + React Testing Library
- Mock `process.env` and `global.fetch` in `vitest.setup.ts`
- Run single test: `pnpm test lib/auth.test.ts`

## Build Gotchas
- Next.js 16 has breaking changes — check `node_modules/next/dist/docs/` if unsure
- `pnpm install --frozen-lockfile` required in CI
- Dependencies pinned to exact versions (no `^` or `latest`)

## Security
- `lib/security.ts` — `validatePath`, `isProtectedPath`, `safeFetch`, `isPrivateIp`, `assertSafeWebhookUrl`, `redactSecrets`
- Never commit `.env*` files (except `.env.example`)
- Protected files: `lib/auth.ts`, `lib/security.ts`, `lib/http.ts`, `app/api/auth/route.ts`, `app/api/settings/route.ts`, `next.config.ts`, `.gitignore`
- Core files (editable but not deletable): `package.json`, `tsconfig.json`, `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `app/api/chat/route.ts`, `app/api/storage/route.ts`, `lib/orchestrator.ts`, `lib/failover.ts`, `lib/storage.ts`, `lib/drive.ts`

## Git
- Branch: `Kilo-cli-work` (do not merge to main, do not push to origin/main)
- All work stays local on this branch

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
