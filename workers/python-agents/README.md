# Python agent worker (contract only, not built or deployed)

Pydantic AI, smolagents and CrewAI are Python packages. They never go into the Vercel bundle. If the owner wants them, they run
in a separate small web service that the owner hosts (for example on a free container host or on the phone runner, T26+).
EDITH talks to it with `lib/sdk/pyworker.ts`. Nothing in the chat uses it yet; a later task (T34 coding agent, T26+ runner) adds the tool.

## Settings (names only, values stay in Vercel env)
- `EDITH_PY_WORKER_URL`: public https address of the worker (no trailing slash needed).
- `EDITH_PY_WORKER_TOKEN`: shared secret. EDITH sends it as `Authorization: Bearer <token>`.
Both must be set, or the client reports "not set up" and does nothing.

## The contract
`POST {EDITH_PY_WORKER_URL}/run`, JSON body:
```json
{ "framework": "pydantic-ai | smolagents | crewai", "task": "text, 1-8000 chars", "input": { "optional": "object" }, "schema": { "optional": "JSON Schema for the answer" } }
```
The worker must answer `application/json`, at most 200 KB, within 60 seconds:
```json
{ "ok": true, "output": { "any": "json" }, "error": "only when ok is false", "logs": ["short lines, max 50"] }
```
Rules for whoever builds the worker: check the bearer token on every call; run `smolagents` code only inside a sandbox with no secrets and
no network to private addresses (it runs model-written code, so it needs the owner's yes, decision Q1); never log the token; keep every
answer short. The TypeScript side rejects answers that do not match this shape.
