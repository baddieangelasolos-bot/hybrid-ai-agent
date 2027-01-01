# EDITH phone runner (T26-T28)

## Terminal commands
In `edith code`: `/mode plan|build`, `/status`, `/git`, `/diff`, `/resume` (the last saved session, kept on the phone), `/clear`, `/exit`. Ctrl+C stops the current answer.

## Quick setup on the phone (Termux)
1. `pkg update -y && pkg install -y nodejs git cloudflared`
2. `git clone https://github.com/baddieangelasolos-bot/hybrid-ai-agent ~/edith && sh ~/edith/runner/bootstrap.sh`
3. `edith pair` (type the EDITH app password once)
4. `edith cli` (keep open; starts the tunnel and the runner)
5. In the app ask: "run `uname -a` on my phone", then tap Approve. Terminal chat: `edith code`.

Pairing stores the secrets encrypted in EDITH's storage; no Vercel variables are needed. If the app password changes, run `edith pair` again. The sections below describe the parts in detail.

Runs commands that the owner approved, on the owner's own phone, and nothing else. It is a Node program with no dependencies (Node 20 or newer), never deployed to Vercel, and not imported by the app.
Status 2026-12-23: built and tested in a Linux sandbox (`node --test runner/test/*.test.mjs`, 32 tests). NOT yet run on a real phone.

## What it does
- Listens on `127.0.0.1:8787` only. The Cloudflare tunnel (outbound only) is what the cloud talks to.
- Every request except `/health` and `/version` needs `Authorization: Bearer <CLI_BRIDGE_SECRET>`.
- A job needs a signed, expiring approval created by the cloud side after you tapped Approve: for this device, this workspace folder, and only the command classes you allowed (`read`, `build-test`, `filesystem-mutate`, `git-mutate`, `network`, `other`). Plan mode allows `read` only.
- Hard blocks no approval can lift: `gh repo delete`, `rm -rf .git`, force-push or delete of a default/protected branch, disk formatting, power commands, recursive delete of `/`, `~`, `..`.
- Jobs are saved to disk before they are accepted, survive a restart as records (`interrupted`/`unknown`, never faked as running), output is capped and secrets are redacted, and every job runs in its own process group so cancel/timeout/shutdown stops the whole tree.
- Results are sent to the cloud as signed callbacks from a disk outbox (retry with backoff and jitter) and kept until the cloud acknowledges.

## Honest limits
- The command checks are heuristics on the command text, NOT a sandbox. The command runs as your phone user. Use a throw-away workspace folder, not your real projects.
- Per-job memory/CPU limits are not enforced (only time and output size). If the phone sleeps, loses network or reboots, jobs stop or become `interrupted`.
- No GitHub or other credential is given to commands. They run with a clean environment (no inherited tokens).

## Files
`src/main.mjs` start | `src/supervisor.mjs` + `start.sh` restart/lock/logs | `src/server.mjs` HTTP | `src/jobs.mjs` queue, run, recover | `src/policy.mjs` hard blocks, classes, workspace | `src/approval.mjs` | `src/callbacks.mjs` | `src/secrets.mjs` | `src/redact.mjs` | `src/util.mjs`.

## Settings (names only; values live in `~/.edith-runner/env`, mode 600, folder mode 700)
`CLI_BRIDGE_SECRET` (32+ characters; the cloud sends it to the runner) | `EDITH_RUNNER_CALLBACK_SECRET` (32+; the runner signs callbacks with it) | `EDITH_CALLBACK_URL` (the cloud address that receives callbacks) | `EDITH_WORKSPACES` (default `~/edith-workspace`) | `EDITH_RUNNER_PORT` (default 8787) | `EDITH_RUNNER_DATA` (default `~/.edith-runner`).
Supervisor: `EDITH_TUNNEL=0` to skip cloudflared, `EDITH_TUNNEL_NAME` (default `edith-cli`), `EDITH_BACKOFF_MAX`, `EDITH_STABLE_SECS`.

## Phone steps (Termux) - written ahead of the bootstrap script, which does not exist yet (T33)
1. Install Termux from F-Droid. `pkg install nodejs git cloudflared`.
2. Keep it alive: run `termux-wake-lock`, set the phone's battery mode for Termux to "Unrestricted", optionally install Termux:Boot to start `runner/start.sh` after a reboot.
3. Create `~/.edith-runner/env` (mode 600) with the two secrets (random, 32+ characters each; generate with `head -c 36 /dev/urandom | base64 | tr '+/' '-_'`), then `sh runner/start.sh`.
4. Create the tunnel (`cloudflared tunnel login`, `cloudflared tunnel create edith-cli`, route it to `http://127.0.0.1:8787`) and put the public address in Vercel as `CLI_BRIDGE_URL`, with `CLI_BRIDGE_SECRET` and `EDITH_RUNNER_CALLBACK_SECRET` (same values).
