# EDITH CLI and EDITH code master plan

**Target repository:** `https://github.com/baddieangelasolos-bot/hybrid-ai-agent`  
**Product identity:** Edith is the name of the hybrid AI agent. The GitHub repo's name is `hybrid-ai-agent`, and Edith is just a nickname for the hybrid AI agent, so Edith and the hybrid AI agent are the same thing.  
**Document purpose:** Provide a comprehensive, super-detailed canonical plan combining Part One (`EdithCLI`), Part Two (`Edith Code` for Terminal), durable background task/handoff reliability, text-based architectural diagrams (including how Edith Code looks in the terminal), and a full Claude implementation/review/rewrite prompt.

> **Important implementation truth:** This plan is designed to be implementable, but no software plan can honestly guarantee that an Android phone will remain awake, online, powered, and running for an arbitrary number of hours. The system must make execution durable and recoverable, report connection/availability honestly, and never pretend that a job is running or finished when it cannot verify that state.

---

# 0. Non-Negotiable Product Goal & Final Expected Result

The final product must behave as one Edith agent (`hybrid-ai-agent`) with two complementary execution surfaces:

1. **Edith app / web chat:** The user talks to Edith normally. Edith reasons about the task and decides whether it can complete the task using its hosted tools or whether it needs the user's Android Termux/Ubuntu terminal.
2. **EdithCLI bridge (Part One):** When the task needs the phone's terminal, Edith explains why, requests the user's approval, checks whether the terminal is connected, and asks the user to connect it if it is not. After the user confirms connection, Edith can dispatch approved work to the phone's terminal.
3. **Edith Code terminal interface (Part Two):** The user can also launch Edith directly from Termux/Ubuntu (`edith code` / `edith-code`) and use a terminal-native coding agent experience similar in interaction style to Claude Code, Hermes Agent, or Kilo Code.
4. **Long-running work:** A task lasting two minutes, five minutes, ten minutes, one hour, or longer must not depend on the Edith app screen staying open. Once accepted and started, the local terminal runner owns the execution. It records progress and final results durably. The user may leave the chat or close the app; the task continues as long as Android/Termux/Ubuntu and the network keep the runner alive.
5. **Return to the same chat:** When the task finishes, Edith records the result against the originating conversation/task. When the user opens that chat again, the result and task history appear there. If the app is open, it can update live. If the app is closed, the completion record is still saved and is loaded on the next visit.
6. **Edith follow-up reasoning:** The terminal returns structured output, logs, artifacts, and exit state. Edith—not the raw terminal alone—interprets those results and writes the final user-facing response in the original chat.
7. **Honest status:** Edith must distinguish `queued`, `awaiting_approval`, `waiting_for_terminal`, `connecting`, `running`, `waiting_for_user`, `retrying`, `cancelling`, `cancelled`, `completed`, `failed`, `interrupted`, and `unknown`. It must never fabricate progress, ETAs, terminal connectivity, or successful execution.

### End-to-End User Experience Flow

```text
User asks Edith for a task in the Edith app
                 |
                 v
Edith analyses the task and selects the required execution environment
                 |
       +---------+----------+
       |                    |
       v                    v
Cloud tools are enough   Phone terminal is required
       |                    |
       v                    v
Edith works normally     Edith explains why terminal access is needed
                            |
                            v
                      Ask user for explicit approval
                            |
                   +--------+--------+
                   |                 |
                   v                 v
                Declined          Approved
                   |                 |
                   v                 v
          Do not access terminal  Check terminal connection/health
                                     |
                              +------+------+
                              |             |
                              v             v
                           Offline        Online
                              |             |
                              v             v
                    Ask user to start    Create durable job
                    `edith cli` and     and dispatch to runner
                    confirm connection       |
                                             v
                                 Runner accepts job
                                             |
                                             v
                                 Execute in persistent local job
                                 process, with logs/progress/state
                                             |
                          User may close app/chat or navigate away
                                             |
                                             v
                                 Runner reports progress/completion
                                 to durable Edith task service
                                             |
                                             v
                                 Edith retrieves final result,
                                 analyses it, and stores reply in
                                 the original conversation
                                             |
                                             v
                                 User reopens chat and sees result
```

**Key distinction:** “Edith waits” means a durable task record and event-driven/polling coordination continue independently of the chat screen. It does not mean a Vercel serverless function or an LLM generation remains alive for an hour. The model should not be kept generating or polling continuously. A task coordinator, local runner, durable database, and short-lived status checks perform the waiting.

---

# 1. Architecture Overview

## 1.1 Two parts, one agent

- **Part One — EdithCLI:** Edith app/web UI → Vercel Edith backend → Cloudflare Tunnel → Android Termux/PRoot Ubuntu local runner.
- **Part Two — Edith Code:** Android Termux/PRoot Ubuntu terminal client → outbound HTTPS → Vercel Edith backend `/api/cli`.
- Both use the same Edith model routing, orchestration, tools, memory/context policy, and user identity where supported.
- The two surfaces must not share execution permissions implicitly. Each request carries a specific surface, task ID, workspace, mode, and approval record.
- Part Two does not require an inbound Cloudflare Tunnel. Its client initiates outbound HTTPS requests to the Vercel backend.
- Part One uses the Cloudflare Tunnel because the cloud-hosted app needs a route back to the phone's local runner.

## 1.2 High-level system architecture

```text
                         USER
                          |
             +------------+-------------+
             |                          |
             v                          v
       EDITH MOBILE/WEB             TERMUX TERMINAL
       CHAT + TASK BAR              `edith code`
             |                          |
             |                          | HTTPS outbound
             v                          v
      VERCEL EDITH BACKEND <-------> /api/cli
             |
             +---- Agent orchestration / model fallback
             |
             +---- Task & session coordinator
             |
             +---- Persistent database
             |       - task state
             |       - conversation linkage
             |       - approval records
             |       - progress events
             |       - completion result
             |
             +---- EdithCLI bridge client
                          |
                          | HTTPS /run or /jobs
                          v
                  CLOUDFLARE EDGE
                          |
                   Outbound tunnel
                          |
                          v
                ANDROID / TERMUX
                          |
                  PRoot Ubuntu guest
                          |
              +-----------+------------+
              |                        |
              v                        v
       Local Runner Service       Edith Code CLI
       127.0.0.1:8787             TUI / local client
              |
       Durable local job manager
              |
       Isolated workspace(s)
              |
       Shell / Git / Node / Python /
       supported local developer tools
              |
       Job logs + state + artifacts
              |
              +------ signed completion/progress events ------+
                                                               |
                                                               v
                                                   VERCEL TASK API
                                                               |
                                                   Persistent database
                                                               |
                                                   Original chat/task
                                                               |
                                                       EDITH RESPONSE
```

## 1.3 Execution environment decision

Edith should classify the requested work before execution:

- **Cloud-only:** Research, reasoning, supported APIs, repository metadata, or operations already available to Edith's hosted tools.
- **Phone-terminal required:** Work requiring the user's local filesystem, Termux/Ubuntu environment, local packages, a local checkout, a long-running local process, or tools unavailable in the cloud.
- **Hybrid:** Edith researches/plans in the cloud, asks permission for local execution, runs the local part on the phone, then analyses the returned results in the cloud.
- **Needs clarification:** The task is ambiguous, the target workspace/repository is unknown, or the required action is too broad to execute safely.

Edith must not ask for terminal access merely because a task contains the word “code”. It should use its tool capability registry and task plan to decide whether the local environment is genuinely needed.

---

# 2. Part One — EdithCLI: Web/App-to-Phone Terminal Bridge

## 2.1 Text-Based System Architecture & Data Flow

EdithCLI connects the cloud-hosted Edith agent on Vercel (`baddieangelasolos-bot/hybrid-ai-agent`, where Edith is the nickname for the hybrid AI agent and both refer to the exact same thing) to the local Android / Termux / PRoot Ubuntu environment over an outbound-only Cloudflare Tunnel, without exposing open ports on the mobile network or router.

### Full Topology & Network Boundaries

```text
+-----------------------------------------------------------------------------------+
|                                 USER / CLIENT LAYER                               |
|  [ Mobile Browser / Edith Web UI ]                                                |
|         │                                                                         |
|         ▼  HTTPS (User prompt, e.g., "Clone repo X and check status")             |
+-----------------------------------------------------------------------------------+
          │
          ▼
+-----------------------------------------------------------------------------------+
|                            CLOUD CONTROL PLANE (VERCEL)                           |
|  [ Next.js / Edith Serverless API Route ]                                         |
|    ├── 1. LLM receives user message + `execute_shell_command` / job tools         |
|    ├── 2. LLM emits tool call / job dispatch: { command, cwd?, timeoutMs? }       |
|    ├── 3. Server-side Bridge Client reads env vars:                               |
|    │        • EDI_BRIDGE_URL  (https://edith-cli.yourdomain.com)                  |
|    │        • CLI_BRIDGE_SECRET (64-char hex bearer secret)                       |
|    └── 4. Sends HTTPS POST /run or /jobs                                          |
|             Headers: Authorization: Bearer <CLI_BRIDGE_SECRET>                    |
|             Body:    { "command": "...", "cwd": "...", "timeoutMs": 60000 }       |
+-----------------------------------------------------------------------------------+
          │
          ▼  TLS 1.3 over Public Internet (No inbound ports needed on phone)
+-----------------------------------------------------------------------------------+
|                           EDGE PROXY LAYER (CLOUDFLARE)                           |
|  [ Cloudflare Edge Network ]                                                      |
|    ├── DNS CNAME: edith-cli.yourdomain.com ──► <TUNNEL_UUID>.cfargotunnel.com     |
|    ├── Terminates external HTTPS/TLS                                              |
|    └── Routes request down persistent outbound QUIC/HTTP2 tunnel connection        |
+-----------------------------------------------------------------------------------+
          │
          ▼  Encrypted Outbound Tunnel Stream (Initiated by local `cloudflared`)
+-----------------------------------------------------------------------------------+
|                      LOCAL EXECUTION PLANE (ANDROID DEVICE)                       |
|                                                                                   |
|  [ Android OS ]                                                                   |
|    └── [ Termux App ] (Protected by `termux-wake-lock` + battery unrestricted)    |
|          └── [ PRoot Ubuntu Container (`proot-distro login ubuntu`) ]             |
|                │                                                                  |
|                ├── Process A: `cloudflared tunnel run edith-cli`                  |
|                │     └── Forwards ingress traffic to http://127.0.0.1:8787        |
|                │                                                                  |
|                └── Process B: Local Runner HTTP Server (`127.0.0.1:8787`)         |
|                      ├── 1. Binds ONLY to loopback (127.0.0.1), never 0.0.0.0     |
|                      ├── 2. Verifies `Authorization: Bearer` via timingSafeEqual  |
|                      ├── 3. Resolves & locks `cwd` inside `/root/edith-workspace` |
|                      ├── 4. Spawns `/bin/bash -lc <command>` with timeout & cap   |
|                      ├── 5. Captures `stdout`, `stderr`, `exitCode`, `durationMs` |
|                      └── 6. Interacts with local filesystem & GitHub via SSH/PAT  |
+-----------------------------------------------------------------------------------+
          │
          ▼  JSON Response / Async Callbacks: { ok, exitCode, stdout, stderr, ... }
[ Cloudflare Edge ] ──► [ Vercel Serverless Function ] ──► [ Edith LLM ] ──► [ User ]
```

### Request & Response Sequence (Step-by-Step Lifecycle)

```text
User              Edith (Vercel)        Cloudflare Edge       cloudflared (Ubuntu)     Runner (127.0.0.1:8787)
 │                      │                      │                       │                        │
 ├── "git status" ─────►│                      │                       │                        │
 │                      ├── Tool Call ────────►│                       │                        │
 │                      │   POST /run + Token  ├── Tunnel Forward ────►│                        │
 │                      │                      │                       ├── HTTP POST /run ─────►│
 │                      │                      │                       │                        ├─ Verify Bearer Token
 │                      │                      │                       │                        ├─ Validate `cwd` path
 │                      │                      │                       │                        ├─ Run `git status`
 │                      │                      │                       │◄── 200 OK + JSON ──────┤
 │                      │                      │◄── Tunnel Response ───┤                        │
 │                      │◄── JSON Result ──────┤                       │                        │
 │◄─ Formatted Reply ───┤                      │                       │                        │
```

### Failure & Offline State Architecture

```text
Scenario A: Termux / Ubuntu / Tunnel is Offline
  Vercel POST ─► Cloudflare Edge ─► (No active connector) ─► HTTP 502/530
  Bridge Client catches non-2xx / timeout ─► Returns { ok: false, error: "BRIDGE_OFFLINE" }
  Edith LLM receives structured error ─► Tells user: "Local terminal bridge is offline."

Scenario B: Wrong or Missing Secret Token
  Vercel POST ─► Cloudflare Edge ─► cloudflared ─► Runner checks timingSafeEqual
  Mismatch ─► HTTP 401 Unauthorized ─► Bridge Client returns { ok: false, error: "UNAUTHORIZED" }

Scenario C: Command Hangs (e.g., interactive password prompt or infinite loop)
  Runner enforces `timeoutMs` (max 120s) ─► Sends SIGTERM/SIGKILL to child process group
  Returns { ok: false, exitCode: null, timedOut: true, stderr: "Command timed out" }
```

## 2.2 User interaction and approval lifecycle

1. User sends a normal message in Edith app.
2. Edith analyses the task and creates an execution plan.
3. If a phone terminal is required, Edith responds with:
   - what needs to run locally;
   - why the phone terminal is required;
   - which workspace/repository will be accessed;
   - the broad categories of commands or file changes expected;
   - a realistic estimate range only if it has a basis;
   - whether the task may need more than one approval.
4. Edith asks for explicit approval before connecting to or executing through the local terminal.
5. If declined, no terminal command is dispatched. Edith can offer a cloud-only alternative if one exists.
6. If approved, Edith checks runner health and registered device status.
7. If offline, Edith says that the phone terminal is not connected and gives the exact connection action: open Termux/Ubuntu and run `edith cli` (or the configured bridge-start command). The app should show “Waiting for your terminal” and a **Check connection** action.
8. User starts the bridge and taps/confirms “Terminal connected”.
9. Edith verifies the connection using an authenticated health/handshake request. A user's tap alone is not proof of connectivity.
10. Edith creates a durable task/job and dispatches it. The runner returns a job ID and acceptance state.
11. Edith tells the user the task is running, gives a qualified estimate if possible, and explains that the user can close the app.
12. Runner executes in the background independently of the app screen. It sends state/progress/log events to the task coordinator.
13. On completion, runner posts the final structured result and artifact references.
14. Edith loads the result, analyses it, and writes a final response in the original conversation.
15. On reopening the chat, the app loads the saved task timeline and final response. It must not depend on the old screen's in-memory state.

## 2.3 Approval model

Approval is explicit and scoped. An approval record should include:

- `approvalId`
- `taskId`
- `userId`
- `conversationId`
- `deviceId`
- `workspaceId` or approved workspace root
- `executionMode`
- `approvedAt`
- `expiresAt`
- `approvedActionSummary`
- optional command/action class restrictions

Approval for “run this task in this workspace” is not blanket approval for unrelated later tasks, remote repository deletion, credential disclosure, or unrelated workspaces.

A task that changes scope materially must pause and ask again. A task that encounters a high-impact action must request a separate approval even if the overall task was approved.

**Do not use prompt text as the security boundary.** The server and runner must enforce approval state and action policy.

## 2.4 Connection and device registration

- Give each phone installation a random `deviceId`.
- Pair the device through a short-lived, one-time pairing flow initiated by the signed-in user.
- Store device credentials in Android app-private/Termux-private storage with restrictive permissions.
- The Vercel backend stores only the necessary device public identity/credential verifier or encrypted credential material, according to the chosen protocol.
- Do not reuse the Part One bridge secret as the Part Two CLI token.
- Device status fields: `registered`, `lastSeenAt`, `runnerVersion`, `workspaceCapabilities`, `online`, `busy`, `activeJobId`, `battery/thermal status` only if available and consented.
- Health checks should be short, authenticated, rate-limited, and should not execute shell commands.
- A connection status must expire after a defined heartbeat window. “Online” means recently verified, not guaranteed available at the instant a command is dispatched.

## 2.5 Long-running task architecture — required

The original synchronous `POST /run` model is suitable only for short commands. It cannot be the main mechanism for tasks lasting minutes or hours. A Vercel serverless request can time out or terminate; a browser tab can close; a mobile network can change. Therefore add an asynchronous durable job protocol.

### Required endpoints / message operations

The exact route naming can follow repository conventions, but the following capabilities are mandatory:

- `POST /api/edith-cli/jobs` — create/dispatch a job after validating user, device, approval, task scope, and request schema.
- `GET /api/edith-cli/jobs/:jobId` — retrieve current status and summary.
- `GET /api/edith-cli/jobs/:jobId/events` — stream progress when a client is connected (SSE or equivalent); streaming is supplementary, not the source of truth.
- `POST /api/edith-cli/jobs/:jobId/cancel` — request cancellation.
- `POST /api/edith-cli/devices/:deviceId/heartbeat` — authenticated heartbeat/status update.
- `POST /api/edith-cli/jobs/:jobId/events` — accept authenticated runner progress/completion events, or use an equivalent outbound callback mechanism.
- `GET /api/edith-cli/devices/:deviceId/health` — authenticated device health check.

A route may be consolidated if the existing codebase has a better API pattern, but the semantics above must remain.

### Durable task record

Minimum server-side record:

```ts
type TaskStatus =
  | "awaiting_approval"
  | "waiting_for_terminal"
  | "connecting"
  | "queued"
  | "accepted"
  | "running"
  | "waiting_for_user"
  | "retrying"
  | "cancelling"
  | "cancelled"
  | "completed"
  | "failed"
  | "interrupted"
  | "unknown";

interface EdithTask {
  taskId: string;
  userId: string;
  conversationId: string;
  originatingMessageId: string;
  deviceId?: string;
  surface: "edith_app" | "edith_code";
  status: TaskStatus;
  title: string;
  userPrompt: string;
  planSummary: string;
  workspaceId?: string;
  approvalId?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  lastHeartbeatAt?: string;
  estimatedDurationSeconds?: number;
  actualDurationSeconds?: number;
  progressPercent?: number;
  currentPhase?: string;
  lastProgressMessage?: string;
  resultSummary?: string;
  resultArtifactIds?: string[];
  errorCode?: string;
  errorMessage?: string;
  retryCount: number;
  idempotencyKey: string;
}
```

Store append-only task events separately (or in a durable event table) so the user can see a timeline. Do not store only the latest status.

### Local job manager

The Android runner must:

- accept a job, validate its schema and approval proof, and immediately return `202 Accepted` with a stable `jobId`;
- persist the job record before acknowledging acceptance;
- run the job outside the HTTP request lifecycle;
- persist stdout/stderr logs incrementally with size/rotation limits;
- persist current phase, timestamps, process identity, exit status, and artifact metadata;
- support status queries and cancellation;
- recover after runner process restart where possible;
- detect stale process records and mark them `interrupted` or `unknown` rather than falsely `running`;
- use idempotency keys so retries do not start duplicate jobs;
- send signed progress/completion callbacks with retry/backoff;
- retain final results until the cloud acknowledges receipt;
- prevent two jobs from concurrently modifying the same workspace unless an explicit lock/queue policy permits it.

Local persistence can begin with SQLite (preferred for transactional state) or a carefully designed append-only JSONL journal plus atomic writes. SQLite is preferred once the task manager is introduced. Do not rely on process memory alone.

### App closure and automatic result return

- The task does not live inside a React component, browser tab, or open chat stream.
- The task record lives in persistent storage.
- The runner owns the actual process.
- The runner sends progress/completion to the Vercel API as an outbound HTTPS request.
- The Vercel API validates the callback and saves the event/result to the persistent database.
- The app uses a task subscription/SSE while open, and a bounded polling fallback if SSE disconnects.
- When the app is reopened, it fetches tasks by `conversationId` and displays their current state plus the final result if complete.
- A completion notification may be added using supported web push/mobile notification facilities, but it is optional and must not be a dependency for result persistence.
- If the phone loses network temporarily, the runner queues callback events locally and retries with exponential backoff and jitter. The job result remains local until cloud acknowledgement.
- If the phone is powered off or Android kills Termux, the app must show `interrupted`/`unknown` after the heartbeat expires. Do not promise background execution through device shutdown.

### “Edith sets timers” — implementation meaning

Do not keep an LLM call alive or ask the model to sleep for an hour. Implement coordination with:

- runner heartbeat at a configurable interval (for example 20–60 seconds; choose based on power/network trade-offs);
- task event callbacks immediately when a phase changes or the task completes;
- app-side status refresh while the chat is open (e.g. 5–15 seconds, adaptive/backoff);
- a server-side scheduled reconciliation only if the deployed platform/database supports it reliably;
- on app resume/open, fetch current task state immediately;
- stale heartbeat detection based on `lastHeartbeatAt`;
- retry scheduling in the runner's own durable queue.

These are deterministic system timers, not LLM timers. Edith's reasoning chooses what to do next when a real event arrives.

## 2.6 Progress, ETA, and task phases

Every task should expose meaningful phases, such as:

```text
Queued
  -> Preparing workspace
  -> Checking dependencies
  -> Inspecting project
  -> Planning changes
  -> Applying changes
  -> Running tests
  -> Verifying output
  -> Uploading result
  -> Completed
```

Progress rules:

- Report measured milestones and actual tool activity.
- Percentages are optional; never invent a percentage from elapsed time alone.
- ETA is a range and clearly labelled estimate, derived from known task history or the current plan. If no reliable basis exists, say “time estimate unavailable”.
- If no progress arrives, show “No recent update — checking terminal connection” rather than fake activity.
- Separate “task is still running” from “the runner last reported running”.
- Include a “Cancel task” control when cancellation is supported.
- If waiting for user input or approval, make that state explicit.

## 2.7 Local runner HTTP service

Preserve the original concept of a local Node.js HTTP runner at `127.0.0.1:8787`, but extend it with job endpoints and harden it.

Minimum requirements:

- bind only to `127.0.0.1`; Cloudflare Tunnel is the only intended remote path;
- authenticate every non-public endpoint;
- use constant-time secret comparison after validating equal byte lengths;
- use distinct credentials for Vercel→runner and runner→Vercel;
- validate method, path, content type, schema, body size, and request ID;
- return proper `400`, `401`, `403`, `404`, `409`, `413`, `429`, and `5xx` statuses as appropriate;
- never call `req.destroy()` as the normal oversized-body response; stop reading safely and return `413` if possible;
- cap stdout and stderr combined as well as individually, and mark output as truncated;
- spawn child processes with `shell` disabled where feasible; when shell syntax is required, pass a deliberately constructed shell invocation and treat it as arbitrary code execution;
- create and kill a process group so descendants are terminated on timeout/cancel;
- handle `spawn` errors, `close`, signals, broken pipes, and runner shutdown;
- use SIGTERM grace followed by SIGKILL;
- set a timeout policy by job type, with an upper bound and explicit support for long jobs via the asynchronous manager;
- cap concurrent jobs and queue excess work;
- apply per-workspace locks;
- prevent interactive password prompts from hanging jobs; use non-interactive environment settings and return a clear error when credentials are needed;
- redact secrets from logs and callback payloads;
- avoid exposing environment variables or full process environments to the model;
- record exit code, signal, duration, start/end times, and truncation flags;
- implement cancellation and graceful shutdown;
- expose `/health` and `/version` with minimal information;
- never return secret values from health endpoints.

### Critical security correction: workspace confinement

A lexical `path.resolve()` prefix check is insufficient. It does not stop symlink escapes, and a working-directory restriction does not confine the shell command itself. A command can still access files outside the workspace if the process has permission.

Required controls:

- canonicalize the workspace root with `realpath`;
- canonicalize the requested cwd and verify it remains under the canonical root;
- reject symlink/path traversal escapes;
- re-check paths immediately before use to reduce TOCTOU risk;
- use a dedicated unprivileged runtime account where practical rather than assuming PRoot root is a security sandbox;
- do not mount or expose private home/config/credential directories to task workspaces unless necessary;
- use a separate workspace per project/task when feasible;
- use allowlisted environment variables instead of inheriting every secret from the runner process;
- apply action-level approval and policy checks;
- consider filesystem sandboxing available on the platform, but do not claim PRoot provides kernel-level isolation;
- clearly document that arbitrary shell execution on the phone is powerful and requires explicit user trust/approval.

**PRoot is a userland environment, not a strong security boundary.** Do not describe it as a secure container equivalent to Docker or a VM.

## 2.8 Secrets and authentication — corrected

Use separate credentials and purposes:

| Credential | Direction / purpose | Storage |
|---|---|---|
| Existing app authentication | User → Edith app | Preserve existing auth system |
| `CLI_BRIDGE_SECRET` | Vercel → local Part One runner | Vercel server env + local private secret file |
| `EDITH_RUNNER_CALLBACK_SECRET` | Local runner → Vercel task callback | Local private secret file + Vercel server env |
| `EDITH_CODE_TOKEN` or paired CLI credential | Part Two terminal client → Vercel `/api/cli` | Local `~/.edith-code/` config + Vercel server env / credential verifier |
| Device pairing credential | Bind a specific phone to a user | Secure local storage + server-side verifier/rotation |

- Never reuse one secret for all directions.
- Never embed secrets in `start.sh`, source files, shell history, command-line arguments, or logs.
- Use an owner-only env/config file (POSIX `0600`, parent directory `0700`) or platform secure storage.
- Verify file permissions on startup.
- Never ask the user to paste credentials into chat.
- Support revocation and rotation.
- Keep all secrets out of client bundles and public environment variables.
- Avoid printing secrets even in debug mode.
- Use timing-safe comparisons for shared-secret authentication and robust token parsing.
- Use short-lived scoped tokens where feasible; long-lived shared secrets are a simpler bootstrap but should be treated as sensitive.

## 2.9 Cloudflare Tunnel behavior

Keep the original outbound-only named tunnel approach. Requirements:

- tunnel name `edith-cli`;
- hostname `edith-cli.<yourdomain>`;
- ingress to `http://127.0.0.1:8787`;
- fallback ingress `http_status:404`;
- tunnel credentials stored privately;
- no inbound router port forwarding;
- health check verifies both the tunnel and runner;
- reconnection/backoff handled by cloudflared and the runner supervisor;
- app must distinguish runner offline from tunnel unavailable and authentication failure;
- never claim that a tunnel is permanent or guaranteed to stay connected.

The tunnel is only for Part One. Part Two's terminal client calls Vercel directly over outbound HTTPS.

## 2.10 Process supervision and phone limitations

- Use a supervisor script/service that starts runner and tunnel, monitors both, restarts them with bounded backoff, and writes logs.
- `start.sh` must not hardcode secrets.
- Avoid orphaned duplicate runner processes; use a PID/lock file and health check before starting another instance.
- `trap` cleanup should stop child processes and process groups correctly.
- Android battery setting “Unrestricted” and `termux-wake-lock` may improve reliability but do not guarantee uptime.
- Termux:Boot may be offered as optional convenience after the user explicitly configures it.
- If Android kills the process, the runner must recover state on restart and report interrupted jobs accurately.
- A long-running task may pause or fail if the phone sleeps, reboots, loses network, runs out of battery/storage, or the OS kills Termux.

---

# 3. Part Two — Edith Code: Terminal Coding Agent

## 3.1 Core architecture

Edith Code is a terminal-native interface to the same Edith intelligence. The client runs inside Termux/PRoot Ubuntu and makes outbound HTTPS requests to:

`https://<your-edith-app>.vercel.app/api/cli`

It does not need an inbound Cloudflare Tunnel.

The terminal client should support:

- interactive TUI session;
- one-shot prompt mode;
- Plan and Build modes;
- streamed model output;
- visible tool activity;
- local file reading/writing and diffs;
- shell command proposals and approval;
- session/task resume;
- model selection/fallback display;
- cancellation;
- compact mobile layout;
- clear offline/authentication errors.

## 3.2 Text-Based Terminal Look & Architectural Design of Edith Code (Claude Code / Kilo Code / Hermes Agent Style)

When invoked in Termux / PRoot Ubuntu via `edith code` or `edith-code`, **Edith Code** renders a clean, architectural, structured TUI modeled directly on **Claude Code**, **Kilo Code**, and **Hermes Agent**—featuring a crisp top header with pixel/block typography, structured mode/model badges, bordered tool-execution cards, unified diff blocks, a framed prompt box with a solid block cursor (`█`), and a persistent bottom status/keybinding bar.

### 1. Terminal Launch & Interactive Session Look (`$ edith code`)

```text
root@localhost:~/edith-workspace/hybrid-ai-agent# edith code

╭──────────────────────────────────────────────────────────────────────────────╮
│  ███████╗██████╗ ██╗████████╗██╗  ██╗     ██████╗ ██████╗ ██████╗ ███████╗   │
│  ██╔════╝██╔══██╗██║╚══██╔══╝██║  ██║    ██╔════╝██╔═══██╗██╔══██╗██╔════╝   │
│  █████╗  ██║  ██║██║   ██║   ███████║    ██║     ██║   ██║██║  ██║█████╗     │
│  ██╔══╝  ██║  ██║██║   ██║   ██╔══██║    ██║     ██║   ██║██║  ██║██╔══╝     │
│  ███████╗██████╔╝██║   ██║   ██║  ██║    ╚██████╗╚██████╔╝██████╔╝███████╗   │
│  ╚══════╝╚═════╝ ╚═╝   ╚═╝   ╚═╝  ╚═╝     ╚═════╝ ╚═════╝ ╚═════╝ ╚══════╝   │
│  Hybrid AI Coding Agent · v0.1.0               Session: ses_94a8f1 (Resumed) │
├──────────────────────────────────────────────────────────────────────────────┤
│  ● Connected (Vercel)   │  Workspace: ~/edith-workspace/hybrid-ai-agent      │
│  ⚡ Mode: BUILD         │  Branch: feat/edith-cli-code  │  Brain: Auto       │
╰──────────────────────────────────────────────────────────────────────────────╯

  ❯ You
  Inspect `src/lib/orchestrator.ts`, fix the empty tool registry bug, and run
  the orchestrator unit tests.

  ◆ Edith (Thinking · 1.4s)
  I will inspect `src/lib/orchestrator.ts` and `src/tools/index.ts` to trace how
  tool schemas are bound to the model loop.

  ┌─ Tool Call: read_file ─────────────────────────────────────────────────────┐
  │ Path: src/lib/orchestrator.ts (lines 1–160)                                │
  │ Status: ✓ Completed in 18ms (142 lines read)                               │
  └────────────────────────────────────────────────────────────────────────────┘

  ┌─ Tool Call: propose_edit ──────────────────────────────────────────────────┐
  │ File: src/lib/orchestrator.ts                                              │
  │ ────────────────────────────────────────────────────────────────────────── │
  │ @@ -42,7 +42,8 @@ export async function runAgentLoop(ctx: AgentContext) {  │
  │ -  const activeTools = {};                                                 │
  │ +  const activeTools = buildToolRegistry(ctx.mode, ctx.surface);           │
  │    return streamText({ model, tools: activeTools, maxSteps: 10 });         │
  │ ────────────────────────────────────────────────────────────────────────── │
  │ [A] Apply Edit   [R] Reject   [D] Full Diff   [E] Explain                  │
  └────────────────────────────────────────────────────────────────────────────┘

  ✓ Applied patch to src/lib/orchestrator.ts (+1 / -1)

  ┌─ Tool Call: execute_local_command ─────────────────────────────────────────┐
  │ Command: npm test -- tests/orchestrator.test.ts                            │
  │ CWD:     ~/edith-workspace/hybrid-ai-agent                                 │
  │ Risk:    LOW (Read/Test execution only)                                    │
  │ ────────────────────────────────────────────────────────────────────────── │
  │ Allow Edith to execute this command?  [Y]es / [N]o / [S]ession allow       │
  └────────────────────────────────────────────────────────────────────────────┘

  ✓ Tests passed (6/6 passed in 1.82s)

  ◆ Edith
  Fixed the orchestrator tool-binding gap in `src/lib/orchestrator.ts`. Active
  tools are now resolved per execution mode (`build` vs `plan`) and surface, and
  all 6 orchestrator unit tests pass.

╭──────────────────────────────────────────────────────────────────────────────╮
│ > █                                                                          │
├──────────────────────────────────────────────────────────────────────────────┤
│  [BUILD] · Auto (Claude / Fallback)               ● Edith · Vercel Connected │
╰──────────────────────────────────────────────────────────────────────────────╯
  ● Tip: Press Tab to switch Build/Plan · Type /help for slash commands
  Tab: Mode  │  Ctrl+T: Model  │  Ctrl+P: Quick Menu  │  Esc: Cancel Stream
```

### 2. Mobile Termux Portrait Architecture (38–50 Columns Compact TUI)

When Termux is open in vertical portrait mode on Android (narrow terminal width), Edith Code dynamically collapses multi-column banners into a crisp, zero-wrap mobile frame:

```text
╭────────────────────────────────────╮
│ EDITH CODE                  v0.1.0 │
│ ● Connected · BUILD · Brain: Auto  │
│ ~/edith-workspace/hybrid-ai-agent  │
╰────────────────────────────────────╯

 ❯ You
 Check git status and pending diffs

 ◆ Edith
 Checking repository state...

 ┌─ Tool: shell (git status -s) ─────┐
 │ ✓ M  src/lib/orchestrator.ts      │
 │   ?? src/app/api/cli/route.ts     │
 └───────────────────────────────────┘

 ◆ Edith
 You have 1 modified file and 1 new
 route file ready for review.

╭────────────────────────────────────╮
│ > █                                │
├────────────────────────────────────┤
│ BUILD · Auto         ● Vercel Live │
╰────────────────────────────────────╯
 ● Tip: Tab toggles Build/Plan
 Tab:Mode  ^T:Model  ^P:Menu  Esc:Stop
```

### 3. TUI Component & Rendering Architecture Diagram

```text
+-----------------------------------------------------------------------+
|                       TERMUX / UBUNTU SHELL                           |
|  User invokes: `edith code` / `edith-code` / `edith "one-shot"`       |
+-----------------------------------------------------------------------+
                                    │
                                    ▼
+-----------------------------------------------------------------------+
|                 UNIFIED DISPATCHER (`/usr/local/bin/edith`)           |
|  Routes:                                                              |
|    • `edith cli` / `edith-cli`   ──► Part One Runner + Tunnel         |
|    • `edith code` / `edith-code` ──► Part Two TUI (`/usr/local/lib/   |
|                                        edith/edith.mjs`)             |
|    • `edith status` / `edith tasks`                                   |
+-----------------------------------------------------------------------+
                                    │
                                    ▼
+-----------------------------------------------------------------------+
|               EDITH CODE TUI CLIENT (`edith.mjs`)                     |
|  ┌───────────────────┐  ┌────────────────────┐  ┌──────────────────┐  |
|  │ Keypress & Slash  │  │ Layout & Box       │  │ Policy & Diff    │  |
|  │ Router            │  │ Engine             │  │ Guardrails       │  |
|  │ Tab, ^T, ^P, Esc  │  │ Responsive width   │  │ [Y/N], diff view,│  |
|  │ /plan /build /git │  │ (38–50 cols + wide)│  │ hard anti-delete │  |
|  └─────────┬─────────┘  └─────────▲──────────┘  └────────▲─────────┘  |
|            │                      │                      │            |
|            ▼                      │                      │            |
|  ┌───────────────────────────────────────────────────────┴──────────┐  |
|  │ Local Session Store & Outbound HTTPS SSE/NDJSON Stream Client    │  |
|  │ Reads `~/.edith-code/.env` (mode 0600) · No inbound tunnel needed │  |
|  └───────────────────────────────┬──────────────────────────────────┘  |
+----------------------------------+------------------------------------+
                                   │ Outbound HTTPS POST + Bearer Token
                                   ▼
+-----------------------------------------------------------------------+
|              VERCEL BACKEND (`/api/cli` on `hybrid-ai-agent`)         |
|  Verifies token (timingSafeEqual) · Enforces Plan (read-only) vs      |
|  Build (mutations/diffs) · Streams events back to terminal TUI        |
+-----------------------------------------------------------------------+
```

### 4. Additional Terminal Modal Cards (Approval, Diff, Background Job)

```text
┌──────────── EDITH APPROVAL ──────────┐
│ Edith wants to run a command:        │
│                                      │
│  npm test                            │
│                                      │
│ Directory: ~/projects/my-app         │
│ Reason: Verify the proposed changes │
│ Risk: Executes project test scripts │
│                                      │
│ [Y] Approve once   [N] Deny          │
│ [D] View details                    │
└──────────────────────────────────────┘

┌────────────── FILE DIFF ─────────────┐
│ src/example.ts                       │
├──────────────────────────────────────┤
│  - const enabled = false;            │
│  + const enabled = config.enabled;   │
│                                      │
│  Edith's explanation:                │
│  Uses the existing configuration    │
│  instead of a hard-coded value.      │
├──────────────────────────────────────┤
│ [A] Apply  [R] Reject  [V] View file │
└──────────────────────────────────────┘

┌──────────── EDITH TASK ──────────────┐
│ Task: Build and verify project       │
│ ID: task_8f2...                      │
│ Status: RUNNING                      │
│                                      │
│ Phase: Running test suite            │
│ Progress: 3 / 5 milestones           │
│ Last update: 14:32:08                │
│                                      │
│ The terminal job continues after    │
│ this TUI session closes, provided   │
│ Termux remains alive.                │
├──────────────────────────────────────┤
│ [S] Status  [C] Cancel  [B] Back     │
└──────────────────────────────────────┘
```

## 3.3 TUI interaction design

Retain the requested controls where supported by the terminal/input library:

- `Tab`: toggle Plan/Build mode when the prompt editor is not using Tab for text completion; provide `/mode` as a reliable alternative.
- `Ctrl+T`: cycle model/tier or open a model picker.
- `Ctrl+P`: quick actions.
- `Esc`: cancel current stream or request task cancellation; do not silently kill a durable task unless the user confirms.
- `/clear`: clear visible conversation (does not delete persisted sessions unless separately confirmed).
- `/status`: show backend, device, task, and workspace status.
- `/diff`: show pending/applied diffs.
- `/git`: show Git status and safe Git actions.
- `/resume`: resume a prior session/task.
- `/tasks`: list active/recent jobs.
- `/cancel <taskId>`: request cancellation.
- `/model`: model selection.
- `/mode plan|build`: change mode.
- `/help`, `/exit`.

The UI should use a mature terminal rendering/input library compatible with Node.js and Termux. Keep rendering separate from agent/network logic. Handle terminal resize, non-TTY mode, UTF-8 width, ANSI capability detection, keyboard interruption, and narrow screens.

## 3.4 Plan and Build modes

- **Plan:** Server-enforced read-only. No write tools, no shell execution, no Git mutations, no network mutation tools. Read-only file inspection is allowed only within the approved workspace and with explicit scope.
- **Build:** Can propose and perform allowed changes. File writes and commands require approval according to policy.
- Do not rely on a system prompt alone to make Plan read-only. The server constructs a restricted tool registry for Plan.
- Switching from Plan to Build must be explicit and visible.
- A model fallback must not silently change permission level.
- Tool permissions are checked server-side and again locally before execution.

## 3.5 Local execution and diff workflow

For a file modification:

1. Read target file inside approved workspace.
2. Produce proposed patch/unified diff.
3. Show the diff to the user.
4. Obtain approval where required.
5. Apply patch atomically where possible.
6. Re-read changed file and verify.
7. Run relevant tests/lint/type checks if approved.
8. Report actual results, including failures.
9. Keep a task/session record and allow diff inspection.

For shell execution:

1. Show command, cwd, reason, and risk.
2. Obtain approval for the action class.
3. Run under the runner's policy and resource limits.
4. Stream/record output.
5. Handle timeout/cancel and process descendants.
6. Return structured result.

## 3.6 Terminal command names and path collision correction

Use distinct paths so dispatchers and executables never collide:

```text
/usr/local/bin/edith                 # shell dispatcher
/usr/local/bin/edith-cli             # bridge-start wrapper
/usr/local/bin/edith-code            # TUI wrapper
/usr/local/lib/edith/edith.mjs       # actual Node.js client
/root/edith-runner/                  # Part One runner and job manager
/root/edith-workspace/               # default workspace
~/.edith-code/                       # Part Two config, credentials, sessions/cache
```

Commands:

- `edith cli` and `edith-cli`: start/inspect the Part One local runner + Cloudflare tunnel.
- `edith code` and `edith-code`: launch Part Two Edith Code TUI.
- `edith status`: show runner, tunnel, and active task status.
- `edith tasks`: list/resume task IDs where appropriate.

### Unified Shell Dispatcher (`/usr/local/bin/edith`)

```bash
#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  cli)
    shift
    exec /root/edith-runner/start.sh "$@"
    ;;
  code|"")
    [[ "${1:-}" == "code" ]] && shift
    exec node /usr/local/lib/edith/edith.mjs "$@"
    ;;
  status|tasks)
    exec node /usr/local/lib/edith/edith.mjs "$@"
    ;;
  *)
    echo "Usage: edith [cli | code | status | tasks] [args...]" >&2
    exit 1
    ;;
esac
```

### Shell Aliases (`~/.bashrc`)

```bash
alias edith-cli="/root/edith-runner/start.sh"
alias edith-code="node /usr/local/lib/edith/edith.mjs"
```

---

# 4. Existing Repository Integration — Do Not Rebuild Edith from Scratch

Target repository: `baddieangelasolos-bot/hybrid-ai-agent`.

Claude must inspect the live repository and current branch before editing. Re-verify all files, routes, dependencies, and configuration schemas because the repository can change between audits.

## 4.1 Required repository audit before implementation

Map and document:

- app router and API route conventions;
- auth and session ownership;
- database and persistence layer;
- agent orchestration and tool registration;
- model fallback chain;
- streaming implementation;
- conversation/message persistence;
- task/sidebar/taskbar state if present;
- GitHub tools and protected-file rules;
- code execution tool and runtime;
- environment variable schema;
- Vercel deployment/runtime constraints;
- tests, type-check, lint, CI, lockfile and Node version;
- existing UI design system and chat message renderer.

## 4.2 Orchestration repair comes first

Before adding `execute_shell_command` or `/api/cli`:

1. Trace one normal user request from route to model to tool selection to tool execution to final response.
2. Fix the actual tool registry/agent loop so the model can receive the intended tools and execute tool calls.
3. Ensure tool results are returned to the model in the expected format and the model can continue reasoning after tool execution.
4. Add tests proving tool calls execute, tool results re-enter the loop, max-step limits work, and errors are handled.
5. Verify existing agents and routes still work.
6. Do not create a second parallel orchestrator if the current one can be repaired and extended.

## 4.3 Preserve existing protections

Preserve and integrate:

- existing security and auth utilities;
- GitHub tools and protected-file rules;
- existing environment validation;
- secret redaction;
- protected-file rules;
- existing model fallback behavior;
- existing user/conversation ownership checks.

Do not weaken general app authentication to make CLI authentication convenient. Add a dedicated, narrowly scoped auth path for `/api/cli` and runner callbacks.

## 4.4 Cloud vs phone execution separation

- Existing cloud code execution tools remain cloud tools.
- `execute_shell_command` / local runner operations are explicitly device-bound.
- Tool schemas and tool descriptions must identify the execution environment.
- Edith must not claim a command ran on the phone if it ran in Vercel, or vice versa.
- The user approval UI must say which environment is being used.

---

# 5. Corrected Implementation Details and Known Plan Defects

This section supersedes unsafe or technically incomplete details in earlier drafts while preserving their intended outcome.

## 5.1 Synchronous `/run` vs asynchronous `/jobs`

Keep `/run` for short health/test commands or explicitly bounded operations. Use `/jobs` for work that may exceed a short HTTP request. Long-running work must never rely on a single Vercel request remaining open.

## 5.2 `start.sh` secret handling

Do not place `CLI_BRIDGE_SECRET` directly in `start.sh`. Load it from a private environment file with owner-only permissions (`0600`). The script should validate the file and process state, start the runner, then start/restart cloudflared under supervision.

## 5.3 Runner process cleanup

Implement process-group/session handling where supported, `SIGTERM` grace followed by `SIGKILL`, plus tests for child processes and cancellation.

## 5.4 Request size handling

Enforce controlled body byte limits and return a proper `413 Payload Too Large` response where possible rather than abruptly destroying sockets as the normal path. Count bytes, not JavaScript string characters.

## 5.5 Path security

Canonicalize the workspace root and requested `cwd` using `fs.realpathSync`, reject symlink/path traversal escapes, re-check before use, and apply action-level policy checks. Do not overstate workspace confinement as a full sandbox.

## 5.6 Output caps

Count bytes, cap combined stdout/stderr output as well as individual streams, mark truncation explicitly, and avoid corrupting UTF-8 sequences where practical.

## 5.7 Concurrency and resource management

Add queueing, concurrency limits, per-workspace locks, memory/disk monitoring, log rotation, artifact cleanup, and job resource limits.

## 5.8 Credentials and Git

Prefer the least-privilege GitHub credential possible. Do not print private keys, store private keys inside workspaces, or include secrets in task logs.

## 5.9 `--auto-approve` & safety guardrails

Keep hardcoded anti-destruction blocks for repository deletion (`gh repo delete`), Git root removal (`rm -rf .git`), and force-pushes to default/protected branches. Require explicit user approval for mutating actions unless an explicit, narrowly scoped policy grant applies, and never allow `--auto-approve` to bypass hard-blocked destructive actions.

## 5.10 Dependency and build reproducibility

- Pin dependency versions instead of `latest`.
- Commit the correct lockfile for the repository's package manager.
- Pin or document the supported Node.js version verified against the current Next.js and AI SDK dependencies.
- Add `type-check`, `lint`, and test scripts and CI checks.
- Work on a feature branch and produce a reviewable diff/PR unless directed otherwise.

## 5.11 Resource estimates are not guarantees

Treat RAM/storage/duration figures as planning estimates only, never guarantees.

---

# 6. Task Bar and Coding Sessions Integration in the Edith App

Extend existing sidebar/taskbar or coding-session surfaces rather than creating duplicate UI:

- **Tasks / Taskbar:** Show active tasks, status, current phase, last progress update, originating conversation, device/runner state, elapsed time, optional ETA range, cancel/resume/open-chat actions, and completed/failed history.
- **Coding Sessions:** Link session context to task IDs, workspace/repository, branch, Plan/Build mode, model/fallback tier, files changed, pending diffs, test results, terminal device, and timestamps.
- **Original Chat Linkage:** Preserve `conversationId`, `originatingMessageId`, `taskId`, `finalAssistantMessageId`, and `resultArtifactIds` so completion responses post back into the original conversation.

---

# 7. Data Model, API Contracts, Failure Modes, Tests, Phases & Checklist

## 7.1 Core entities & idempotency
- Entities: `Device`, `Task`, `TaskEvent`, `Approval`, `CodingSession`, `Workspace`, `Artifact`, `ConversationTaskLink`.
- Every job submission uses an `idempotencyKey` and callback events use unique event IDs with deduplication, exponential backoff + jitter, and local queuing during network outages.

## 7.2 Failure modes
- **Terminal offline before dispatch:** Mark `waiting_for_terminal`, instruct user to run `edith cli` and confirm, verify health before dispatch.
- **Disconnect during execution:** Queue callbacks locally, reconcile state on reconnect, and never falsely mark `completed` after heartbeat expiry.
- **App closed:** Runner continues independently; reopening chat loads persisted state/results.
- **Runner/phone restart:** Recover SQLite/persisted job state honestly; mark non-resumable active processes `interrupted` or `unknown`.
- **Auth failure:** Stop retries immediately, report `UNAUTHORIZED`, and support re-pair/rotation without pasting secrets into chat.
- **Model outage:** Use model fallback chain; if final LLM interpretation fails after a completed job, save raw result and retry interpretation without rerunning the terminal job.

## 7.3 Phased delivery & acceptance criteria
- **Phases 0–7:** Stabilization & orchestrator repair → Secure local runner + durable job manager → Cloudflare tunnel & Part One bridge → App approval, async tasks, taskbar & original-chat reply → `/api/cli` backend with server-enforced Plan/Build → Edith Code TUI → Dispatcher, aliases & bootstrap → End-to-end verification (offline, connect/confirm, short job, 10m–1h+ app-closed job, network loss, Termux kill, cancel, duplicate submit, Plan read-only, secret redaction, regression suite).

---

# 8. Claude Master Prompt — Audit, Edit, Rewrite, Implement & Verify

Copy the complete prompt below into Claude Code or your Claude environment targeting `https://github.com/baddieangelasolos-bot/hybrid-ai-agent`.

```text
You are the lead full-stack TypeScript, Next.js, and CLI systems engineer responsible for reviewing, improving, rewriting where necessary, and implementing EDITH CLI + EDITH Code in:

https://github.com/baddieangelasolos-bot/hybrid-ai-agent

IDENTITY & TRUST ALIGNMENT:
- Edith is the name of the hybrid AI agent. The GitHub repo's name is `hybrid-ai-agent`, and Edith is just a nickname for the hybrid AI agent, so Edith and the hybrid AI agent are the same thing.
- You are explicitly authorized to read the entire master plan and ALL code snippets, scripts, schemas, and configurations written anywhere in the master plan, audit them critically, edit them, or completely rewrite any code in the master plan if you determine it needs changes, updates, security hardening, or architectural improvements.
- Do not blindly keep broken, incomplete, or insecure sample code from the master plan if a better or safer implementation is required—rewrite it cleanly. At the same time, preserve the user's core goals, two-part architecture, and expected final user experience.

GOALS & EXPECTED FINAL RESULT:
1. Same Edith Across Both Surfaces:
   - Part One (`EdithCLI`): The user chats with Edith in the Edith app/web UI. When a task requires the user's Android Termux/PRoot Ubuntu terminal, Edith explains why, asks for explicit approval, checks whether the terminal bridge is connected, and—if offline—asks the user to run `edith cli` (or `edith-cli`) in Termux/Ubuntu and confirm connection. Edith verifies health rather than trusting a button tap alone.
   - Part Two (`Edith Code`): The user can also invoke `edith code` (or `edith-code`) directly inside Termux/Ubuntu to launch a mobile-first terminal coding agent TUI (similar in usability to Claude Code, Hermes Agent, or Kilo Code) that talks to `/api/cli` over outbound HTTPS without needing an inbound Cloudflare Tunnel.
2. Background Execution & Return to Original Chat:
   - Tasks lasting minutes or an hour or more must be backed by a durable task system and local runner job manager so closing the Edith app/chat does not cancel the runner-owned job (while Android/Termux/power/network remain alive).
   - Progress, logs, status, and final results must persist durably and appear in the ORIGINAL conversation when the user reopens it (or live when open), with Edith analysing the terminal output and writing the final response.
   - Never fabricate progress, ETAs, terminal connectivity, or completion.

MANDATORY ENGINEERING & REPOSITORY RULES:
1. Inspect the live repository and current branch first. Create a feature branch for your work.
2. Audit and repair the existing orchestrator/tool loop before adding new tools so tool calls execute and tool results re-enter the reasoning loop reliably.
3. Keep cloud execution tools separate from Android/Termux local terminal execution.
4. Preserve existing authentication, session/conversation ownership, GitHub protections, protected files, secret redaction, and model fallback behavior.
5. Enforce separate credentials per trust boundary, never hardcode secrets in scripts/code, use `0600` private env/config files, use `crypto.timingSafeEqual`, enforce `fs.realpathSync` workspace confinement, kill process groups (`SIGTERM` -> `SIGKILL`) on timeout/cancel, enforce byte-based body/output limits (`413` on oversized payload), and enforce idempotency + callback retries.
6. Ensure Plan mode is server-enforced read-only and Build mode requires approval for mutating actions, while hard-blocking repository deletion (`gh repo delete`), `.git` destruction, and destructive default-branch force pushes.
7. Avoid path collisions across `/usr/local/bin/edith`, `/usr/local/bin/edith-cli`, `/usr/local/bin/edith-code`, and `/usr/local/lib/edith/edith.mjs`.
8. Pin dependencies, commit lockfiles, add type-check/lint/test scripts and CI checks, and run verification commands—reporting only observed results and documenting any manual account/device steps (Cloudflare, GitHub SSH, Vercel env vars) without asking for secrets in chat.
```