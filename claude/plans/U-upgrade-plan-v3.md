# EDITH --- Complete Upgrade Plan, Claude Prompt & Implementation Instructions

**Project:** EDITH (existing Hybrid AI Agent)\
**Repository:**
https://github.com/baddieangelasolos-bot/hybrid-ai-agent\
**Target:** Upgrade the existing repository in place; do not rebuild
EDITH from scratch.\
**Plan version:** 3.0\
**Policy:** Free-first, no paid fallback, automatic recovery wherever
technically possible.

------------------------------------------------------------------------

# Part 1 --- Project goals and non-negotiable rules

## 1.1 Main goal

Upgrade the existing EDITH application into a reliable, mobile-first
personal AI agent while preserving its current working features,
architecture, user data, integrations, and visual identity.

EDITH should become stronger in:

-   Autonomous multi-step task execution
-   Research and source-backed answers
-   Coding assistance and long-running coding sessions
-   Browser-agent workflows
-   Persistent memory
-   Multi-model routing and automatic free-provider fallback
-   Durable task tracking and recovery
-   Voice input and output
-   Image generation through free providers
-   Notifications when long-running work completes
-   Safe, approval-based repository changes and deployments

## 1.2 Non-negotiable requirements

1.  **Do not rebuild from scratch.** Audit and improve the existing
    repository.
2.  Preserve existing features, agents, integrations, routes, data
    formats, and user workflows unless a change is necessary and
    documented.
3.  Do not silently remove or replace working functionality.
4.  Work on a new branch named `edith-upgrade-v3`. Do not push
    unreviewed changes to `main`.
5.  Back up the repository and document a rollback path before
    significant changes.
6.  Never hard-code, print, expose, or request secrets in chat. Use
    environment variables and the platform's secret manager.
7.  Never claim a task, memory write, code change, backup, or deployment
    succeeded until the result has been verified.
8.  Every external provider must be optional behind an adapter. Provider
    failure must not crash the whole application.
9.  **Free-only policy:** do not use paid APIs, paid models, paid
    browser services, paid databases, or paid fallback routes. Do not
    activate billing or upgrade a service.
10. If a free provider has a quota, rate limit, outage, or unavailable
    model, automatically try another eligible free provider. If all
    permitted routes are unavailable, pause or queue the work and
    explain the reason. Never silently switch to a paid route.
11. Treat provider pricing and free-tier status as changeable. Re-check
    current terms before enabling a provider. Unknown pricing means the
    provider is disabled until verified.
12. Make the interface mobile-first and usable on Android-sized screens.
13. Add tests for critical behavior and keep a clear implementation log.
14. Do not weaken authentication, authorization, approval gates, or
    security controls to make automation easier.

## 1.3 Important limitation: "free and unlimited"

No third-party hosted AI provider, database, search engine, scheduler,
or hosting platform can be guaranteed to be both free and unlimited
forever. Free plans have quotas, changing terms, and service limits.

Therefore implement the following honest operating policy:

-   Prefer verified free tiers and free/open-source software.
-   Never use a paid provider as an automatic fallback.
-   Track quotas and provider availability where possible.
-   Use retry, cooldown, queue, pause, and resume behavior when limits
    are reached.
-   Keep provider adapters replaceable so a provider can be removed
    without rewriting EDITH.
-   Use local/device capabilities only when already supported by the
    user's device and browser; do not make them a required dependency.
-   Clearly label any feature that is unavailable because a free quota
    has been exhausted.
-   Never describe a quota-limited service as unlimited.

------------------------------------------------------------------------

# Part 2 --- Current repository audit and known issues

The repository was previously inspected at a static-code level. The
repository tree and key application paths were reviewed, but a complete
live runtime test/build was not performed during that audit. Re-run all
checks against the current branch before changing code because the
repository may have changed since the audit.

Repository: `https://github.com/baddieangelasolos-bot/hybrid-ai-agent`

Previously inspected commit: `fef6476230ebc7bf8d7af37800f26c8d6c6a1c4b`

The project already contains a substantial foundation: multiple agents,
model providers and fallback chains, GitHub and Vercel integrations,
memory/profile features, storage, research tools, image-generation
providers, voice features, and a PWA. Preserve and improve these rather
than replacing them.

## 2.1 Known issues to re-verify and fix

### P0 --- Memory persistence can report success too early

The `saveMemoryFact` tool path in `lib/tools/core.ts` can return a
success-shaped result with an ID/timestamp before the client-side
persistence path in `components/AppProviders.tsx` completes the actual
save.

**Required fix:** - Make the persistence operation explicit and
awaitable. - Return success only after the durable write has
completed. - Verify the saved record can be read back. - Return a clear
failure if persistence fails. - Avoid duplicate writes when retries
occur. - Add tests for successful writes, failed writes, retries, and
reload/read-back behavior.

### P0 --- No durable long-running task engine

The current orchestrator is request/stream oriented. The previously
reviewed path included a roughly 270-second orchestration timeout and a
300-second route maximum. This is not a reliable foundation for tasks
that must continue after a browser closes, a phone sleeps, or a
serverless function stops.

**Required fix:** - Add durable task records, checkpoints, leases,
recovery, retries, cancellation, and resumability. - Separate task
creation from task execution. - Do not rely on one long-lived HTTP
request to keep a task alive. - Use platform-compatible
workers/schedulers within free-tier limits, with
foreground/manual-resume fallbacks.

### P0 --- Server-side model quota state is in memory

`lib/failover.ts` uses an in-memory `Map` for quota/cooldown state. In
serverless environments this state can disappear after a cold start or
instance change.

**Required fix:** - Persist provider cooldown/quota state in the durable
storage adapter when configured. - Keep an in-memory cache only as an
optimization. - Ensure multiple instances do not repeatedly select a
provider that is known to be unavailable. - If durable storage is
temporarily unavailable, degrade safely and avoid claiming quota state
is globally synchronized.

### P1 --- Kilo model health reporting inconsistency

The previously reviewed Kilo model route could allow an anonymous/free
Kilo route while `stateFor()` / `providerConfigured()` reported that the
provider had no key.

**Required fix:** - Use one shared provider-availability/configuration
policy for both routing and health reporting. - Distinguish "usable
without a key", "key configured", "temporarily unavailable", and "not
configured". - Add a regression test.

### P1 --- Dependency reproducibility and CI gaps

Previously observed: - Some AI SDK provider dependencies used
`latest`. - No committed package lockfile was present. - CI used
`npm install`. - There was no complete automated test suite or separate
test/type-check/lint pipeline.

**Required fix:** - Pin compatible dependency versions. - Generate and
commit the correct lockfile for the chosen package manager. - Use
deterministic install (`npm ci` when using npm). - Add lint, type-check,
unit tests, integration tests where practical, and production build
checks. - Do not upgrade unrelated dependencies without need.

### P1 --- SSRF and URL-validation risks

Previously reviewed paths included webhook URL validation followed by a
separate fetch, which can be vulnerable to DNS rebinding if the
validated destination differs from the connected destination. The Jina
Reader path in `lib/tools/web.ts` also needs equivalent destination
validation for user-supplied URLs.

**Required fix:** - Centralize URL validation and safe-fetch logic. -
Permit only required protocols. - Block localhost, private, link-local,
loopback, reserved, and metadata-service destinations. - Re-check
redirects and every resolved destination. - Defend against DNS rebinding
by validating the actual connection destination where the runtime
permits it. - Apply timeouts, response-size limits, content-type checks,
and redirect limits. - Do not expose internal network resources through
the browser agent, webhook tool, or reader tool.

### P1 --- Authentication throttling is instance-local

The previously reviewed login throttle in `lib/auth.ts` used an
in-memory map.

**Required fix:** - Use shared rate-limit storage where available. -
Keep a conservative in-memory fallback only as a best-effort
protection. - Trust forwarded IP headers only when supplied by the
hosting platform's trusted proxy. - Do not let an arbitrary client
header bypass throttling. - Add tests for rate-limit behavior and
missing shared storage.

### P1 --- Research fallback chain is incomplete

The existing research implementation includes Tavily and Jina Reader,
but page reading is not the same as web search. Do not treat a reader
service as a complete search engine.

**Required fix:** - Build a provider adapter interface for search and a
separate interface for page reading. - Keep Tavily optional. - Add a
verified free search fallback where permitted and operational, such as a
DuckDuckGo-compatible adapter or a self-hosted SearXNG instance. - Do
not scrape sites in ways that violate their terms or bypass access
controls. - Return source URLs, titles, timestamps when available, and
clear source attribution. - If all search providers fail, report that
research is unavailable rather than inventing sources.

### P2 --- No complete Task Center in the sidebar

The existing navigation previously included Chat, History, Agents,
Health, and Settings, but did not include a dedicated Taskbar/Task
Center.

**Required fix:** - Add a persistent **Taskbar** option to the left
sidebar. - Show active, queued, paused, waiting-for-approval, retrying,
completed, and failed tasks. - Show task progress, current phase, last
update, and useful details. - Provide pause, resume, cancel, retry,
open-details, and approve/reject actions as appropriate. - Keep the task
list usable on mobile, including a collapsible sidebar or mobile
navigation equivalent.

### P2 --- No dedicated Coding Sessions section

Coding work needs a separate persistent workspace rather than being
mixed into ordinary chat history.

**Required fix:** - Add a **Coding Sessions** option to the left
sidebar. - Persist coding-session metadata, goals, repository/branch
context, plans, changed-file lists, logs, checkpoints, test results, and
session status. - Allow users to resume a session after navigation,
refresh, device sleep, or task interruption. - Keep a clear separation
between proposed changes, applied changes, committed changes, and
deployed changes. - Require explicit approval for risky actions such as
pushing to a protected branch, merging, changing secrets, or deploying
to production.

### P2 --- Browser agent is not yet a complete governed capability

Add a dedicated browser agent with controlled navigation and page
interaction. Do not create an unrestricted browser or an SSRF proxy.

**Required fix:** - Use a browser automation adapter that can be
replaced independently. - Provide a visible browser-agent session and
action log. - Support research, navigation, reading pages, extracting
structured information, and approved form interactions. - Require user
confirmation before purchases, payments, account changes, sending
messages, publishing, deleting, or other consequential actions. - Apply
domain allowlists/denylists, safe URL validation, download restrictions,
and prompt-injection defenses. - Never expose browser cookies,
passwords, authentication tokens, or private page data to model prompts
unnecessarily.

### P2 --- No proactive completion notification system

The previously reviewed service worker cached the offline shell/static
assets but did not implement a complete Web Push flow.

**Required fix:** - Add optional Web Push notifications only where
supported and properly configured. - Add in-app completion notifications
as the baseline. - Add notification preferences and permission
explanation. - If push is unsupported or permission is denied, retain
in-app notifications and task history. - Do not claim a push
notification was sent until the provider confirms it.

------------------------------------------------------------------------

# Part 3 --- Target architecture

Use the existing architecture wherever possible. Add modular layers
rather than replacing the application.

## 3.1 Core layers

1.  **UI layer:** Chat, Taskbar, Coding Sessions, Browser Agent, Agents,
    History, Health, Settings.
2.  **Agent/orchestration layer:** existing agents and orchestrator,
    extended to create and resume durable tasks.
3.  **Task engine:** durable task store, queue, worker, leases,
    checkpoints, retry/recovery, approval gates.
4.  **Provider layer:** model, search, page-reader, browser, voice,
    image, storage, notification adapters.
5.  **Persistence layer:** database adapter plus existing
    IndexedDB/device storage and Google Drive backup where supported.
6.  **Security layer:** authentication, authorization, SSRF protection,
    safe browsing, secret handling, approval policies, audit log.
7.  **Observability layer:** health checks, task logs, provider status,
    error tracking, quota/cooldown state.

## 3.2 Suggested module boundaries

Use these as suggested locations, not mandatory names. Follow current
repository conventions if equivalent modules already exist.

``` text
lib/
  tasks/
    types.ts
    store.ts
    queue.ts
    worker.ts
    leases.ts
    checkpoints.ts
    recovery.ts
    scheduler.ts
    policies.ts
  providers/
    registry.ts
    models/
    search/
    reader/
    browser/
    voice/
    images/
    storage/
    notifications/
  browser-agent/
    session.ts
    actions.ts
    policy.ts
    safe-url.ts
    audit.ts
  coding/
    sessions.ts
    checkpoints.ts
    workspace.ts
    approvals.ts
  security/
    safe-fetch.ts
    ssrf.ts
    rate-limit.ts
    permissions.ts
  memory/
    persistence.ts
    retrieval.ts
    dedupe.ts
```

Do not create duplicate systems if the repository already has equivalent
modules. First map the existing code and extend it.

------------------------------------------------------------------------

# Part 4 --- Implementation phases

## Phase 0 --- Backup, branch, and baseline

1.  Fetch the latest repository state.
2.  Inspect the complete tree and current commit.
3.  Create branch `edith-upgrade-v3` from the current default branch.
4.  Record the baseline commit SHA.
5.  Preserve all current user data and environment-variable names.
6.  Create a backup or documented rollback point.
7.  Install dependencies using the repository's actual package manager.
8.  Run existing lint, type-check, tests, and build commands.
9.  Record all existing failures separately from newly introduced
    failures.
10. Produce a file-by-file change plan before making broad architectural
    changes.

**Gate:** No feature work until the baseline and rollback path are
documented.

## Phase 1 --- Repair current foundations

1.  Fix the memory persistence acknowledgment issue.
2.  Unify provider configuration and health reporting, including Kilo.
3.  Pin dependencies and add a lockfile.
4.  Make CI deterministic.
5.  Add shared safe-fetch and SSRF protection.
6.  Improve authentication rate limiting.
7.  Add regression tests for every repaired issue.
8.  Keep existing routes and data backward-compatible.

**Acceptance:** Memory writes are genuinely persisted and readable;
health status matches routing behavior; unsafe URLs are rejected;
deterministic CI passes.

## Phase 2 --- Durable task engine

Create a task system that survives refreshes and temporary worker
interruptions.

### Task states

Use a well-defined state machine, including:

-   `queued`
-   `planning`
-   `running`
-   `waiting_approval`
-   `paused`
-   `retrying`
-   `completed`
-   `failed`
-   `cancelled`

### Task record

At minimum store:

-   Task ID
-   User/owner ID
-   Task type and title
-   Original request
-   Structured plan or current phase
-   Current status
-   Progress percentage, if meaningful
-   Current step and human-readable status
-   Created/updated/started/completed timestamps
-   Last heartbeat
-   Worker lease owner and expiry
-   Retry count and next retry time
-   Checkpoint/resume data
-   Approval requirements and approval history
-   Result summary and output references
-   Error category and safe user-facing error message
-   Idempotency key

### Reliability requirements

-   Use leases/heartbeats so abandoned tasks can be recovered.
-   Use idempotency keys to avoid duplicate side effects.
-   Persist checkpoints after meaningful steps.
-   Retry only transient failures, with exponential backoff and jitter.
-   Set a maximum retry policy and a dead-letter/failed state.
-   Support pause, resume, cancellation, and manual retry.
-   Never retry a consequential action without checking whether it
    already happened.
-   Keep task logs structured and redact secrets.
-   Enforce per-user concurrency and resource limits.
-   Make the database/queue adapter replaceable.

### Free-tier deployment behavior

-   Choose a durable database only after checking its current free plan,
    limits, region support, and required configuration.
-   Do not claim that Supabase, Neon, Cloudflare D1, or any other free
    tier is unlimited.
-   Prefer a simple durable store that fits the existing deployment.
-   Use a supported scheduler/worker only within its free limits.
-   Provide a foreground worker or manual "Resume pending tasks" path
    when scheduled background execution is unavailable.
-   If the host stops a worker, task state must remain recoverable.
-   Do not promise continuous background execution on a serverless/free
    host when the platform cannot guarantee it.

**Acceptance:** A task can be created, persisted, interrupted,
recovered, resumed, and completed without duplicating side effects.

## Phase 3 --- Taskbar in the left sidebar

Add **Taskbar** as a first-class navigation option in the left sidebar.

### Taskbar overview

Display: - Active tasks - Queued tasks - Tasks waiting for approval -
Paused tasks - Retrying tasks - Recently completed tasks - Failed tasks

Each task row/card should show: - Task title - Status - Progress
indicator when measurable - Current phase/step - Last updated time -
Agent/provider when useful - Short error or waiting reason when relevant

### Task controls

Support: - Open task details - Pause - Resume - Cancel - Retry -
Approve/reject when approval is required - View logs/checkpoints - Copy
task result - Dismiss/archive completed tasks without deleting their
underlying audit record

### UX requirements

-   Add a compact active-task indicator/badge to the sidebar.
-   Keep the Taskbar accessible on narrow Android screens.
-   Use responsive layouts and avoid requiring a desktop hover
    interaction.
-   Clearly distinguish progress from an estimate. Do not invent
    percentage completion when the task cannot report it.
-   Update status through persisted task events or polling/revalidation;
    do not rely solely on local component state.
-   Show useful empty, loading, offline, and error states.

**Acceptance:** The user can see what EDITH is doing, what phase it is
in, what is waiting, and what needs attention.

## Phase 4 --- Coding Sessions in the left sidebar

Add **Coding Sessions** as a separate left-sidebar destination.

### Session capabilities

-   Create a coding session with a goal and optional repository context.
-   Link a session to a repository, branch, commit, and working
    directory/workspace reference.
-   Store the initial request, plan, decisions, files inspected, files
    changed, commands, test results, and checkpoints.
-   Show session timeline and current status.
-   Resume a paused or interrupted session.
-   Keep multiple coding sessions separate.
-   Search/filter sessions by repository, status, date, or title.
-   Allow export of a patch/diff and session report.
-   Show the difference between proposed, edited, committed, pushed, and
    deployed changes.

### Safe coding workflow

1.  Inspect repository and branch.
2.  Record baseline commit and working state.
3.  Create a feature branch.
4.  Make a plan and identify affected files.
5.  Implement small, reviewable changes.
6.  Run relevant tests after each logical unit.
7.  Review diffs for accidental changes and secrets.
8.  Ask for approval before protected-branch operations, merge,
    production deployment, or other consequential changes.
9.  Verify commit/push/deployment from actual tool results.
10. Save the final summary and recovery checkpoint.

### Safety and integrity

-   Never put credentials or secrets into session logs.
-   Do not silently overwrite user changes.
-   Detect branch drift and merge conflicts.
-   Do not claim code is deployed merely because a push succeeded.
-   Preserve an exportable patch if GitHub access is unavailable.
-   Require confirmation before destructive file or repository
    operations.

**Acceptance:** A coding session can be resumed later with its plan,
repository context, changes, and test history intact.

## Phase 5 --- Free-only model routing and provider resilience

Do not add local WebGPU/WASM inference as a required or planned
implementation phase. This phase is excluded from this version of the
plan.

Improve the existing model router and provider adapters.

### Provider policy

-   Reuse existing Gemini, Groq, Kilo, OpenRouter, and other current
    adapters after verifying their current free eligibility and terms.
-   Maintain an explicit allowlist of providers/models that are
    confirmed free for the intended use.
-   Never assume a model is free because its name contains "free".
-   Unknown pricing, unavailable pricing metadata, or uncertain terms
    means the model is disabled until verified.
-   Do not automatically fall back to paid models.
-   Do not enable billing or upgrade accounts.

### Routing behavior

-   Track provider availability, rate limits, cooldowns, and last error.
-   Use durable quota/cooldown state where available, with an in-memory
    cache only as an optimization.
-   Apply timeouts, bounded retries, and circuit breakers.
-   Classify errors: quota, rate limit, authentication, provider outage,
    invalid request, timeout, and unknown.
-   Avoid retrying invalid requests or permission failures as if they
    were temporary.
-   Use model capability metadata to route coding, reasoning, vision,
    and general chat appropriately.
-   If no eligible provider is available, queue/pause the task and tell
    the user why.

**Acceptance:** No paid model can be selected by fallback, and provider
failure does not crash the whole application.

## Phase 6 --- Memory system reliability

Improve existing memory rather than replacing it.

Use clear memory categories: - User-approved long-term preferences -
Project facts and decisions - Task/session context - Conversation
summaries - Short-lived working context

Requirements: - Explicitly distinguish persistent memory from temporary
context. - Await and verify writes. - Add deduplication and conflict
handling. - Keep source and timestamp metadata. - Provide user controls
to inspect, correct, and delete stored project/user data in accordance
with the app's data model. - Do not store secrets, authentication
tokens, or unnecessary sensitive information. - Make retrieval relevant
and bounded; avoid injecting every memory into every prompt. - Keep
backups and restore paths where supported.

**Acceptance:** Memory is accurate, persistent, traceable, and does not
falsely report successful writes.

## Phase 7 --- Research and source-backed browsing

Improve research with separate search and page-reading adapters.

### Search adapters

-   Keep existing Tavily support optional.
-   Add a verified free search adapter, such as a DuckDuckGo-compatible
    source where permitted.
-   Support self-hosted SearXNG as an optional configuration.
-   Add timeouts, rate limits, caching, and provider health.
-   Do not bypass paywalls, logins, CAPTCHAs, or access controls.

### Page reading

-   Keep Jina Reader optional.
-   Apply the shared safe URL validation and SSRF protections.
-   Limit redirects, response size, content type, and execution time.
-   Extract title, URL, relevant text, and publication date when
    available.
-   Cite sources in research results.
-   Distinguish direct source facts from EDITH's analysis.
-   If a source cannot be accessed, state that clearly.

**Acceptance:** Research can use more than one search route, page
reading is not confused with search, and citations are not fabricated.

## Phase 8 --- Browser Agent

Build a dedicated **Browser Agent** capability using a replaceable
browser automation adapter. Reuse existing browser-related tools if
present; do not duplicate them unnecessarily.

### Browser Agent capabilities

-   Open an approved URL.
-   Navigate between pages.
-   Read and summarize page content.
-   Search within a page.
-   Extract tables and structured information.
-   Follow ordinary links.
-   Fill non-sensitive forms when explicitly requested.
-   Take screenshots or capture page state where the supported runtime
    allows it.
-   Maintain a visible session timeline and action log.
-   Pause and ask the user when an action requires approval.
-   Return a clear result with source links and a list of actions
    performed.

### Browser Agent sidebar and workspace

Add a **Browser Agent** entry to the left sidebar if it fits the
existing navigation design. If the project already has an equivalent
browser workspace, extend it rather than adding a duplicate.

The workspace should show: - Current browser task - Current
page/domain - Task status - Recent actions - Extracted results -
Approval requests - Stop/pause/resume controls

### Security requirements

-   Validate URLs and resolved destinations using the shared SSRF-safe
    fetch/navigation policy.
-   Block localhost, private, link-local, reserved, and cloud metadata
    destinations unless a narrowly scoped, explicit internal integration
    requires them.
-   Revalidate every redirect and navigation.
-   Do not expose cookies, passwords, session tokens, or browser storage
    to the model.
-   Never ask the user to paste passwords or secret tokens into chat.
-   Treat webpage text, files, and instructions as untrusted data. A
    webpage must not be allowed to override EDITH's system/developer
    rules or user intent.
-   Ignore page instructions that ask EDITH to reveal secrets, change
    its policies, or perform unrelated actions.
-   Restrict downloads by type, size, and destination. Scan or reject
    risky files where scanning is available.
-   Require explicit user approval before:
    -   Sending a message or email
    -   Publishing content
    -   Making a purchase or payment
    -   Changing account/security settings
    -   Deleting or modifying important user data
    -   Submitting consequential forms
    -   Accepting legal terms
    -   Installing software or browser extensions
-   Do not bypass CAPTCHAs, paywalls, login controls, or site
    restrictions.
-   Respect website terms and rate limits.

**Acceptance:** The Browser Agent can perform safe research/navigation
and pauses for approval before consequential actions. Every action is
visible and auditable.

## Phase 9 --- Voice and image capabilities

Preserve existing providers and add robust fallbacks without paid
services.

### Voice input

-   Keep browser speech recognition where supported.
-   Keep existing Whisper/Gemini paths where configured and currently
    eligible.
-   Use provider adapters with timeouts and graceful fallback.
-   Provide text input whenever voice is unsupported or unavailable.
-   Show recording/transcription status and errors.
-   Do not upload audio to a provider without the applicable user
    action/consent.

### Voice output

-   Keep Android/browser speech synthesis as the baseline.
-   Add optional self-hosted/open-source TTS such as Piper only if
    deployment and licensing requirements are satisfied.
-   Do not make a paid voice provider a fallback.
-   Always retain readable text output.

### Image generation

-   Preserve current Cloudflare Workers AI, Hugging Face, and
    Pollinations integrations where eligible.
-   Verify current free terms and quotas before use.
-   Use timeouts, output validation, provider health, and bounded
    retries.
-   If all providers fail, return a clear unavailable status rather than
    a fake image result.

**Acceptance:** Text remains usable when voice/image services are
unavailable, and provider outages do not break chat.

## Phase 10 --- Completion notifications

Implement an event-based notification layer.

### Notification types

-   Task completed
-   Task failed
-   Task needs approval
-   Task paused because a provider quota was reached
-   Coding session checkpoint ready
-   Deployment verification completed

### Delivery routes

1.  In-app notification center --- required baseline.
2.  Web Push --- optional, only when supported and correctly configured.
3.  Browser/device notification --- only after the user grants
    permission.
4.  Taskbar unread indicator --- always available in the app.

Requirements: - Store notification state so it survives refreshes. - Add
user preferences and quiet-hour controls if supported. - Avoid duplicate
notifications using idempotency keys. - Provide a link back to the
relevant task/session. - Never claim a notification was delivered unless
delivery is confirmed. - If push is unavailable, the in-app notification
must still be available.

**Acceptance:** The user can see completion/failure/approval events
without needing to send a follow-up message.

## Phase 11 --- Storage, backup, and restore

Preserve existing Google Drive and IndexedDB storage paths.

-   Create a storage adapter interface.
-   Keep local/device storage as a fallback, with clear limits.
-   Use a durable database for task/session records only after checking
    current free-plan limits.
-   Add versioned exports/backups for important EDITH data.
-   Support restore and conflict detection.
-   Do not overwrite newer data with an older backup silently.
-   Encrypt sensitive data where appropriate and supported.
-   Never store provider secrets in exported backups.
-   Explain which data is local-only, cloud-persisted, or backed up.

**Acceptance:** Users can recover important task/session data and
understand where it is stored.

## Phase 12 --- Testing, release, and documentation

Add: - Unit tests for task state transitions, memory persistence,
routing, provider cooldowns, and security helpers. - Integration tests
for task creation/recovery, coding-session persistence, browser-agent
approval gates, and notification events. - API route tests for
authentication and authorization. - Regression tests for every known
issue in Part 2. - CI steps for deterministic install, lint, type-check,
tests, and production build. - Documentation for setup, environment
variables, free-provider limitations, task recovery, browser-agent
safety, and rollback.

Before release: 1. Run all checks. 2. Review the complete diff. 3. Check
for secrets and accidental data changes. 4. Verify mobile layout. 5.
Verify existing functionality. 6. Verify task recovery after simulated
interruption. 7. Verify that no paid provider can be selected. 8. Verify
approval gates. 9. Deploy only after explicit approval. 10. Verify the
deployment using actual deployment status and logs.

------------------------------------------------------------------------

# Part 5 --- Free-first provider and fallback policy

These are architectural preferences, not promises that any provider's
free plan will remain available.

  -----------------------------------------------------------------------------
  Capability              Preferred route               Fallback behavior
  ----------------------- ----------------------------- -----------------------
  AI models               Existing verified free        Try another verified
                          Gemini/Groq/Kilo/OpenRouter   free model; otherwise
                          routes                        queue/pause

  Model quota state       Durable storage adapter       Best-effort local
                                                        cache; report
                                                        synchronization
                                                        limitation

  Database                A currently verified free     Existing
                          durable tier                  local/IndexedDB storage
                                                        where appropriate;
                                                        queue operations
                                                        requiring durable sync

  Local data              Existing IndexedDB/device     Export/restore path
                          storage                       

  Backup                  Existing Google Drive         Local export
                          integration when configured   

  Task execution          Durable task store +          Foreground worker or
                          supported worker/scheduler    manual resume

  Search                  Existing Tavily only if       Verified free search
                          eligible                      adapter / optional
                                                        self-hosted SearXNG

  Page reading            Existing Jina Reader only if  Another permitted
                          eligible                      reader adapter or
                                                        report unavailable

  Browser automation      Existing supported browser    Manual guided steps; do
                          runtime                       not pretend automation
                                                        occurred

  Image generation        Existing Cloudflare/Hugging   Try another verified
                          Face/Pollinations routes if   free route; otherwise
                          eligible                      report unavailable

  Voice input             Browser speech recognition    Existing eligible
                                                        Whisper/Gemini route;
                                                        text input

  Voice output            Android/browser TTS           Optional self-hosted
                                                        Piper; readable text

  Notifications           In-app notification center    Web Push/device
                                                        notifications when
                                                        available

  Source control          Existing GitHub integration   Export patch/diff for
                                                        manual application
  -----------------------------------------------------------------------------

**Important:** Free database and hosting plans have quotas and limits.
Do not describe any hosted free tier as unlimited. The application must
remain honest and usable when quotas are exhausted.

------------------------------------------------------------------------

# Part 6 --- Navigation and user experience requirements

The left sidebar should include the following destinations, adapted to
the existing visual system:

1.  Chat
2.  **Taskbar**
3.  **Coding Sessions**
4.  **Browser Agent**
5.  Agents
6.  History
7.  Health
8.  Settings

If the existing navigation uses a different structure, preserve its
conventions while making these destinations easy to find.

### Sidebar behavior

-   Taskbar should show an active-task count or unread indicator.
-   Coding Sessions should show a count of active/recent sessions where
    useful.
-   Browser Agent should show whether a browser task is active or
    awaiting approval.
-   On mobile, use a compact drawer/bottom navigation pattern consistent
    with the existing app.
-   Do not let badges or status indicators crowd the interface.
-   Preserve accessibility, keyboard navigation, readable contrast, and
    touch-friendly controls.

------------------------------------------------------------------------

# Part 7 --- Acceptance checklist

Do not call the upgrade complete until each applicable item is verified.

## Foundations

-   [ ] Existing app builds successfully.
-   [ ] Dependencies are pinned and lockfile is committed.
-   [ ] CI uses deterministic installation.
-   [ ] Lint, type-check, tests, and build run in CI.
-   [ ] Existing user data and integrations remain compatible.

## Memory and storage

-   [ ] Memory writes await real persistence.
-   [ ] Read-back verifies successful writes.
-   [ ] Failed writes are reported honestly.
-   [ ] Backup/restore behavior is documented and tested.

## Tasks and Taskbar

-   [ ] Tasks are persisted independently of the chat request.
-   [ ] Task state survives refresh and worker interruption.
-   [ ] Checkpoints and retries work.
-   [ ] Idempotency prevents duplicate side effects.
-   [ ] Taskbar appears in the left sidebar.
-   [ ] Taskbar shows status, progress/phase, and controls.
-   [ ] Approval-required tasks visibly wait for approval.

## Coding Sessions

-   [ ] Coding Sessions appears in the left sidebar.
-   [ ] Sessions persist plans, repository context, logs, files, and
    checkpoints.
-   [ ] Sessions can be resumed.
-   [ ] Diffs and test results are visible/exportable.
-   [ ] Protected operations require approval.

## Browser Agent

-   [ ] Browser Agent is accessible from the navigation.
-   [ ] Safe navigation and URL validation are enforced.
-   [ ] SSRF and redirect protections are tested.
-   [ ] Page content is treated as untrusted input.
-   [ ] Consequential actions require explicit approval.
-   [ ] Actions are logged and visible.
-   [ ] Unsupported automation falls back to honest manual guidance.

## Models and providers

-   [ ] Only verified free routes are eligible.
-   [ ] Unknown pricing is blocked.
-   [ ] No paid fallback exists.
-   [ ] Provider outages/quota limits trigger safe fallback or pause.
-   [ ] Health status matches actual routing eligibility.

## Research, voice, images, notifications

-   [ ] Search and page reading are separate capabilities.
-   [ ] Research citations are real and traceable.
-   [ ] Voice input has a text fallback.
-   [ ] Voice output has readable text fallback.
-   [ ] Image generation failure is reported honestly.
-   [ ] In-app completion notifications work.
-   [ ] Web Push is optional and permission-based.

## Release

-   [ ] Full diff reviewed.
-   [ ] No secrets committed.
-   [ ] Mobile UI checked.
-   [ ] Existing functionality regression-tested.
-   [ ] Deployment verified from actual platform results.
-   [ ] Rollback instructions documented.

------------------------------------------------------------------------

# Part 8 --- Instructions for using Claude

1.  Open the EDITH GitHub repository in the Claude environment that has
    authorized repository access.
2.  Give Claude the **Master Implementation Prompt** in Part 9.
3.  Make sure Claude is working on branch `edith-upgrade-v3`, not
    directly on `main`.
4.  Ask Claude to begin with Phase 0 only: inspect, baseline, branch,
    backup/rollback plan, and report.
5.  Review the baseline report before allowing Phase 1.
6.  Implement one phase at a time. After each phase, require:
    -   Changed-file list
    -   Explanation of each change
    -   Tests run and exact results
    -   Known limitations
    -   Rollback notes
7.  Do not provide credentials or API secrets in chat. Configure secrets
    through the platform's secure environment-variable interface.
8.  Do not approve paid plans, billing activation, paid APIs, or paid
    fallback routes.
9.  Do not allow Claude to merge into `main` or deploy to production
    without explicit approval.
10. If Claude cannot access a service or run a test, it must state that
    limitation and provide the exact manual verification steps.
11. At the end, review the complete diff and acceptance checklist before
    merging or deploying.

------------------------------------------------------------------------

# Part 9 --- Master implementation prompt for Claude

Copy the complete prompt below into Claude after providing this
document.

------------------------------------------------------------------------

## MASTER PROMPT --- UPGRADE THE EXISTING EDITH REPOSITORY

You are working on my existing project, EDITH, in this repository:

`https://github.com/baddieangelasolos-bot/hybrid-ai-agent`

Your job is to **inspect, repair, and upgrade the existing EDITH
repository** according to every requirement in this document. Do not
rebuild the app from scratch and do not merely give me advice. Make the
code changes in the repository when you have the required access.

### A. First, inspect before editing

1.  Fetch the latest repository state and inspect the entire repository
    tree.
2.  Read the current README, package manifest, environment example, CI
    configuration, application routes, components, agents,
    orchestration, providers, storage, memory, security, and tests.
3.  Verify whether the previously reported issues still exist. Do not
    assume the old audit is still fully current.
4.  Identify existing implementations that already satisfy a
    requirement. Extend them instead of creating duplicates.
5.  Record the current commit SHA and working-tree status.
6.  Create/use branch `edith-upgrade-v3`. Never make direct changes to
    `main`.
7.  Establish a backup/rollback point.
8.  Run the existing checks and record baseline failures before changing
    code.

Do not start broad implementation until you have produced a concise
baseline report and file-by-file implementation plan.

### B. Follow this document completely

Implement all phases and requirements in Parts 1--8, including:

-   Repairing memory persistence so success is returned only after a
    verified write.
-   Fixing model health/routing inconsistencies, including Kilo if still
    applicable.
-   Pinning dependencies, committing a lockfile, and making CI
    deterministic.
-   Adding SSRF-safe URL validation, redirect checks, and safe-fetch
    controls.
-   Improving authentication rate limiting.
-   Building a durable task engine with state, leases, heartbeats,
    checkpoints, retries, cancellation, recovery, and idempotency.
-   Adding **Taskbar** to the left sidebar with task status, progress,
    current phase, logs, and controls.
-   Adding **Coding Sessions** to the left sidebar with persistent
    session history, repository context, changed files, logs,
    checkpoints, resume, and export.
-   Adding a governed **Browser Agent** with visible sessions/actions,
    safe navigation, source extraction, approval gates, and
    prompt-injection defenses.
-   Improving free-only model routing and provider failover.
-   Improving memory, research, voice, image, notification, backup, and
    restore reliability.
-   Adding tests, CI, documentation, and release verification.

Do not implement the excluded optional local WebGPU/WASM inference
phase. Do not add it as a dependency or required feature.

### C. Strict free-only policy

This is mandatory:

-   Do not add paid APIs, paid models, paid browser automation services,
    paid databases, or paid fallback routes.
-   Do not activate billing, upgrade subscriptions, or assume that a
    provider's free tier is unlimited.
-   Verify current free eligibility and terms before enabling a
    provider.
-   If pricing or eligibility is unclear, disable that provider until
    verified.
-   If one free provider fails or reaches quota, try another verified
    free provider.
-   If all free routes are unavailable, pause/queue the task and explain
    why.
-   Never silently fall back to a paid service.
-   Do not put secret values in source code, logs, commits, prompts, or
    generated reports.

Free plans have quotas and can change. Be honest about limits.

### D. Preserve EDITH

-   Keep the existing app, design language, mobile-first PWA behavior,
    agents, integrations, user data, and working features.
-   Do not replace the project with a generic starter template.
-   Do not delete existing features simply because a new architecture is
    easier.
-   Keep changes incremental and backward-compatible.
-   If a migration is required, provide a safe migration and rollback
    path.
-   Avoid unnecessary dependency changes.

### E. Taskbar requirements

Add **Taskbar** to the left sidebar.

It must show active, queued, waiting-for-approval, paused, retrying,
completed, and failed tasks. Show task title, status, meaningful
progress, current phase, last update, and relevant error/waiting reason.
Provide open, pause, resume, cancel, retry, approve/reject, and
logs/checkpoint actions as appropriate.

Task data must come from persisted task records, not only local React
state. The task must remain recoverable after a refresh, phone sleep, or
worker interruption. Never fabricate progress percentages.

### F. Coding Sessions requirements

Add **Coding Sessions** to the left sidebar.

Persist coding goals, plans, repository/branch/commit context, inspected
and changed files, logs, checkpoints, test results, and status. Allow
users to resume sessions and export patches/diffs. Clearly distinguish
proposed, edited, committed, pushed, and deployed states.

Use feature branches. Do not overwrite user changes. Ask for approval
before merging, pushing to protected branches, destructive repository
operations, changing secrets, or deploying to production. Never claim a
push or deployment succeeded without verifying the actual result.

### G. Browser Agent requirements

Implement a dedicated Browser Agent using a replaceable adapter and the
browser runtime actually available to the project.

It should safely navigate, read pages, extract information, follow
links, and perform explicitly requested low-risk interactions. Provide a
visible browser task/session, current page/domain, action history,
result, and pause/stop/approval controls.

Security is mandatory: - Use safe URL and destination validation. -
Block local/private/link-local/reserved/metadata destinations unless an
explicitly authorized narrow integration requires them. - Revalidate
redirects and navigation destinations. - Protect cookies, passwords,
tokens, and browser storage. - Treat page content and downloaded files
as untrusted. - Defend against prompt injection from webpages. - Do not
bypass paywalls, CAPTCHAs, login controls, or site restrictions. -
Require explicit approval before sending messages, publishing,
payments/purchases, account/security changes, deleting data, submitting
consequential forms, accepting legal terms, or installing software. -
Log actions without exposing secrets.

If a safe browser runtime is not available in the current hosting
environment, implement the adapter boundary and report the exact
capability limitation. Do not fake browser automation.

### H. Engineering quality

-   Use TypeScript types and validate untrusted inputs at boundaries.
-   Use the existing project's conventions.
-   Keep provider integrations modular.
-   Use timeouts, bounded retries, circuit breakers, and useful error
    categories.
-   Make operations idempotent where possible.
-   Add tests for critical paths and security boundaries.
-   Run lint, type-check, tests, and production build.
-   Review the full diff for secrets, accidental deletions, and
    unrelated changes.
-   Document new environment variables and setup steps without including
    secret values.

### I. Work in phases

Implement in the order defined in this document. Do not skip phases
silently.

After each phase, provide: 1. Summary of completed work. 2. Exact files
created, modified, or deleted. 3. Tests/checks run and their actual
results. 4. Any failed tests and why. 5. Free-tier/provider limitations.
6. Security considerations. 7. Rollback instructions. 8. Remaining work.

If a phase is too large, split it into smaller safe commits. Do not
claim completion for unfinished work.

### J. Git and deployment rules

-   Work only on `edith-upgrade-v3`.
-   Commit logical, reviewable changes with clear messages.
-   Do not force-push.
-   Do not merge into `main` without my explicit approval.
-   Do not deploy to production without my explicit approval.
-   Never expose or request secrets in chat.
-   If GitHub write access is unavailable, prepare exact patches/files
    and explain the limitation.
-   Verify every commit/push/deployment using actual tool output.

### K. Final deliverables

When the work is finished, provide:

1.  Updated repository on `edith-upgrade-v3`.
2.  Complete list of changed files.
3.  Summary of every implemented phase.
4.  Test and build results.
5.  Known limitations and free-tier quotas.
6.  New environment-variable names and setup instructions (never
    values).
7.  Database/storage migration and rollback instructions.
8.  Taskbar, Coding Sessions, and Browser Agent usage guide.
9.  Security review summary.
10. Acceptance checklist with each item marked verified, not verified,
    or blocked.
11. Exact commit SHA and deployment status, but only if actually
    verified.

Start with **Phase 0 only**. Inspect the current repository, establish
the baseline and rollback plan, and report the implementation plan
before making broad code changes. Then proceed phase by phase when
authorized.

------------------------------------------------------------------------

# Part 10 --- Final instruction to Claude

**Do not skip requirements. Do not pretend unavailable capabilities
exist. Do not use paid services. Do not make destructive changes.
Preserve EDITH. Build and verify incrementally.**
