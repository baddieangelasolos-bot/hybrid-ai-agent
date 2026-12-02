# EDITH Upgrade Plan v3 — Implementation Report

Branch: `edith-upgrade-v3` (base: `main` at `3464c79e6fdbbc20e03fb98d0959a9ccdab8337f`)

Everything in this upgrade runs on free services only. No paid APIs, models, or databases were added, and no free tier is described as unlimited. Where a capability can fail (quota, network, provider outage), the app now says so honestly instead of pretending success.

## Baseline (Phase 0)

Measured on `main` at the SHA above before any change:

- `npx tsc --noEmit`: **47 lines of type errors** — a half-finished agent-ID refactor (legacy ids `researcher`, `reasoner`, `writer`, `vision`, `image`, `quick` vs the registry `auto`, `coder`, `expert`, `leader`, `meta`, `planner`, `oneforall`, `study`, `crawl`, `retriever`, `selfmod`, `vercel`, `translator`, `image-gen`), plus broken imports in `lib/orchestrator.ts`, `lib/capabilities.ts`, and `lib/agents/self-modifier.ts`.
- `npm run build`: passed only because `next build` does not type-check the same surface; the app was one refactor away from a broken deploy.
- Dependencies: AI SDK packages pinned to `latest` (non-reproducible installs), **no `package-lock.json` committed**.
- CI: a single job running `npm install` + `next build` — no typecheck, no tests, no cache.
- Login throttling was in-memory only and trusted `x-forwarded-for` blindly.
- `saveMemoryFact` returned `saved: true` before any persistence happened.

## Phase 1 — Foundations

- **Agent-ID refactor completed.** Every legacy id is remapped at the boundary (`lib/router.ts`, `lib/commands.ts`, `lib/skills.ts`, `components/ChatScreen.tsx`, `components/Composer.tsx`, `app/(app)/agents/page.tsx`, `app/api/transcribe/route.ts`). `npx tsc --noEmit` is now clean.
- **Memory persistence is verified, not assumed.** `lib/memory.ts` gets a pure `mergeFact` (dedupe, 200-fact cap) and `persistAndVerify` (save, read back, throw on mismatch). `lib/tools/core.ts` `saveMemoryFact` returns `{ accepted, saved: false, pendingPersistence }`; `components/AppProviders.tsx` persists, verifies, and notifies success or failure honestly.
- **Kilo health consistency.** `lib/models.ts` exposes `providerUsable` / `providerUsableWithoutKey`; `app/api/health/models/route.ts` now reports keyless Kilo-lane models as `ready` (the same models routing will actually use) instead of a misleading `no-key`.
- **Deterministic installs.** All `latest` ranges pinned to concrete caret versions; `package-lock.json` committed; CI uses `npm ci`.
- **Deterministic CI.** `.github/workflows/ci.yml`: checkout → Node 22 with npm cache → `npm ci` → `tsc --noEmit` → `vitest run` → `next build` with a dummy `APP_PASSWORD`.
- **SSRF-safe fetching.** New `lib/safe-fetch.ts`: https-only default, blocks localhost/private/link-local/metadata IPs, resolves DNS and re-checks every address (DNS-rebinding defense), revalidates each redirect (max 3), size and content-type limits. `app/api/browser/fetch/route.ts` routes all agent page reads through it.
- **Auth rate limiting.** `lib/auth.ts`: async `isThrottled` / `recordFailure` / `clearFailures` with a pluggable `RateLimitStore` (`setRateLimitStore`) so a multi-instance deployment can share counters; `clientIp` trusts `x-forwarded-for` only on Vercel or when `TRUST_PROXY_HEADERS=1`.
- **Regression tests.** Vitest 3.2.4 (free), 8 suites / 56 tests covering routing, throttling, SSRF, task engine, memory merge, search parsing, and browser policy.

## Phase 2 — Durable task engine (`lib/tasks/`)

- Nine-state machine (`queued → planning → running → waiting_approval / paused / retrying → completed / failed / cancelled`) with a validated `TRANSITIONS` map; invalid transitions are rejected.
- Leases (90 s TTL) with heartbeats; `recoverAbandoned()` re-queues tasks whose worker died mid-run.
- Exponential backoff with full jitter, retryable-category classification, honest per-category user messages.
- Idempotency keys: duplicate `createTask` calls return the original task.
- Per-user concurrency cap (`MAX_RUNNING_PER_USER = 2`).
- Checkpoints: handlers persist progress after every step so interrupted ticks resume without repeating side effects.
- Approval gates: handlers call `ctx.requestApproval(reason)`; the task parks in `waiting_approval`; approving re-queues it for the worker, rejecting fails it with `approval-denied`. (Fixed during implementation: approved tasks previously re-entered `running` with no lease and could never be re-claimed.)
- Stores are pluggable (`configureTaskStore`); default is in-memory, and `/api/tasks/snapshot` exports/imports a full snapshot so the free-tier deployment keeps durable copies through the app's existing Drive-first client storage.
- Worker: `GET /api/tasks/worker` runs due tasks. On Vercel serverless there is no guaranteed background execution, so the Taskbar page ticks it every 15 s while open and offers a manual "Resume" — stated plainly rather than hidden.
- API: `/api/tasks` (list/create), `/api/tasks/[id]` (get/action), `/api/tasks/worker`, `/api/tasks/snapshot`. All behind `requireAuth`, Node runtime.

## Phase 3 — Taskbar (`app/(app)/tasks/page.tsx`)

Live task list with status, progress, step, attempt count, events, and actions (pause / resume / cancel / retry / approve / reject). Includes the notification center (approvals, completions, failures) and the worker tick. Sidebar (`components/AppShell.tsx`) shows badges for pending approvals and active tasks.

## Phase 4 — Coding Sessions (`app/(app)/coding/page.tsx`, `lib/coding.ts`)

Session model with logs, checkpoints, and outputs. `requiresApproval` gates pushes to protected branches and deployments behind explicit confirmation (banner in the UI). Sessions persist through the app's existing storage and export as plain text.

## Phase 5 — Free-only model routing

The routing table stays free-only; the Kilo keyless lane is treated as usable without a key everywhere (`providerUsableWithoutKey`), so health, routing, and the agents page agree. No paid provider was added; no quota is presented as unlimited.

## Phase 6 — Memory reliability

Covered in Phase 1: verified writes, pure merge, honest pending state. `factsForPrompt` keeps prompts bounded to the newest facts.

## Phase 7 — Search vs reader separation

- `lib/search.ts`: provider chain Tavily (optional key) → SearXNG (`SEARXNG_URL`) → keyless DuckDuckGo lite. The DDG parser was fixed during implementation (snippets were silently dropped by the regex). All providers failing returns `ok: false` with the real errors — never invented results.
- `lib/reader.ts`: Jina reader (free) with a direct `safeFetchText` fallback, prompt-injection screening (`guardText`), and secret redaction.
- `lib/tools/web.ts` now goes through these adapters instead of ad-hoc fetching.

## Phase 8 — Browser Agent (read-only with approval gates)

`lib/browser-agent/policy.ts`: navigate / read / search_page / follow_link / extract are allowed; form_fill requires approval; form_submit, download, login, purchase, publish, message_send, delete, and settings_change are blocked with a plain explanation telling the user to do them manually. `looksLikeInjection` screens page text; every page is wrapped in an `UNTRUSTED PAGE CONTENT` notice. `lib/browser-agent/session.ts` + `app/(app)/browser/page.tsx` give the session UI; every destination is pre-checked client-side and revalidated server-side with DNS checks.

## Phase 9 — Voice & image fallbacks

Voice transcription keeps its Groq Whisper → Gemini chain; image generation keeps the free Cloudflare → Hugging Face → Pollinations chain. Both report failures honestly (already the case; verified, no changes needed beyond the typecheck fixes).

## Phase 10 — Notifications

`lib/tasks-client.ts` keeps a notification store (`notify/items`) fed by task transitions (approvals requested, completions, failures); the Taskbar and the sidebar badge surface them.

## Phase 11 — Storage & backup

Task snapshots and coding sessions flow through the existing Drive-first storage with IndexedDB fallback and the self-healing sync queue. `/api/tasks/snapshot` is the export/import point. No new storage service, no paid database.

## Phase 12 — Tests, CI, docs

- 8 test suites, 56 tests (`npx vitest run`), all green.
- `npx tsc --noEmit` clean; `npm run build` green.
- CI runs all three on every push/PR.
- Excluded per plan: local WebGPU/WASM inference.

## New environment variables (all optional)

| Name | Purpose |
| --- | --- |
| `KILO_API_KEY` | Only if you have a Kilo key; the keyless free lane works without it |
| `SAMBANOVA_API_KEY` | SambaNova free tier, auto-detected |
| `SEARXNG_URL` | Self-hosted SearXNG JSON endpoint, used before the DDG fallback |
| `TRUST_PROXY_HEADERS` | `1` only behind a trusted proxy that sets `x-forwarded-for` (Vercel needs nothing) |

## Rollback

1. `git checkout main && git revert <merge-commit>` — or simply merge/revert per commit; each phase is a separate commit.
2. No data migration exists: tasks live in memory + client snapshots, so a rollback loses nothing server-side.
3. Remove the four optional env vars above from Vercel if desired; nothing else depends on them.

## Free-tier limitations (stated plainly)

- Serverless has no background worker: tasks advance when the app is open (15 s tick) or via a manual/cron-triggered `GET /api/tasks/worker`. A cron hit does not need the app open, but Vercel free cron schedules are limited.
- The in-memory task store resets on cold starts; snapshots are the durability mechanism. Plug a free KV/DB adapter via `configureTaskStore` for stronger guarantees.
- DuckDuckGo lite can ask for a human check; search then fails honestly until it works again.
- Login throttling is per-instance unless a shared `RateLimitStore` is configured.

## Acceptance checklist

- [x] Baseline recorded and all pre-existing type errors fixed
- [x] Memory writes verified with honest pending/saved reporting
- [x] Kilo health matches routing reality
- [x] Dependencies pinned + lockfile committed, `npm ci` in CI
- [x] CI: typecheck + tests + build, deterministic
- [x] SSRF-safe fetch with DNS and redirect checks
- [x] Auth throttling hardening with pluggable shared store
- [x] Durable task engine: states, leases, checkpoints, retries, idempotency, approvals
- [x] Taskbar sidebar with worker tick and notifications
- [x] Coding Sessions sidebar with approval gates for push/deploy
- [x] Free-only model routing, keyless-lane consistency
- [x] Search/reader separation with honest failures
- [x] Browser Agent with blocked consequential actions and injection screening
- [x] Voice/image fallbacks verified
- [x] Notifications on task transitions
- [x] Snapshot backup path
- [x] 56 unit tests green; typecheck clean; build green
- [x] Docs, env var names, rollback instructions

## Audit round 2 (post-review fixes)

The independent review flagged nine remaining gaps; this round closes them.

| # | Finding | Fix |
| --- | --- | --- |
| 1 | DNS-rebinding defense incomplete: connection not pinned to the validated IP | `lib/safe-fetch.ts` now dials the literal validated address (`node:http`/`node:https` with a pinned `lookup` and SNI = hostname), retries each validated address, streams the body under the size cap, and every caller inherits the protection |
| 2 | Webhook tool bypassed the shared fetch policy | `lib/tools/webhook.ts` now sends through `safeFetchText` (POST, https-only, redirects blocked, size/time capped) |
| 3 | Reader returned no publish date | `lib/reader.ts` extracts `publishedAt` from Jina metadata, `article:published_time`, date metas and `<time datetime>` |
| 4 | Health page could crash on stale model keys | `MODEL_BY_KEY` lookups are guarded in `app/(app)/health/page.tsx` |
| 5 | Taskbar gaps: no restore-before-work, no archive UI, single task type | `restoreIfEmpty` runs before the first list render; completed/failed/cancelled tasks can be dismissed (archive) and viewed via "Show archived"; the composer offers research / web-monitor / coding / browser types |
| 6 | Coding sessions: approval could fake push/deploy status; broad approval window; no list filters | `app/api/coding/verify` verifies a push from the GitHub branch API and a deploy from the Vercel deployment API; status only advances on verified evidence; `requiresApproval('pushed', …)` now always fires; list has search + status + repo filters; session deletion uses `storage.remove` |
| 7 | Browser agent: no persistence, no injection banner, link leakage, extraction not wired | Sessions persist through app storage; flagged sessions show a persistent security banner; `extractLinks` keeps only public https hosts; new authenticated `/api/browser/extract` answers a goal about a page with untrusted-data framing; `form_fill` reports the honest no-automation capability note |
| 8 | Notifications only appeared while the Taskbar was open; no settings restore/import | `components/TaskBridge.tsx` polls on every page and drives the worker; Settings > App and data gains Restore from backup with version checking, conflict detection (newer copy wins) and recursive secret stripping (`lib/import-export.ts`); exports now carry `version: 2` |
| 9 | No ESLint; thin test coverage for new paths | ESLint 9 flat config (`eslint-config-next`) with a passing `npm run lint` wired into CI; 12 new tests (import/export parsing + secret stripping, session persistence, injection flagging, honest form_fill notice); lint + typecheck + tests + build all green |

### Honest residual limits (unchanged by design)

- The task store is still in-memory server-side; device snapshots plus the pluggable `configureTaskStore` remain the durability story until a free KV adapter is configured.
- The browser agent is a read-only page reader on the free tier: it says so instead of faking forms, downloads or logins.
- Task execution still only registers the research-family handlers; other task types create and track but need real handlers before they can run autonomously.
