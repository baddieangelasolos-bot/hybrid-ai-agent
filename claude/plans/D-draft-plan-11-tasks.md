# **Draft Plan for EDITH (Hybrid AI Agent)**

> **Identity Note:** **EDITH** is a nickname for the **hybrid AI agent** (already built, deployed, and running on mobile/web via its GitHub repository and Vercel deployment).

---

## Prompt for Claude (Implementation Instructions, Goals & Expected Results)

Copy and paste the prompt below alongside this draft plan when instructing Claude to implement these upgrades inside the hybrid AI agent's GitHub repository:

> **Prompt for Claude:**
> You are working inside the GitHub repository for the **hybrid AI agent** (nicknamed **EDITH**), which is already built, deployed on Vercel, and running on mobile/web. Your job is to implement the **Draft Plan for EDITH** cleanly inside this existing repository without breaking its current core functionality.
>
> ### Instructions
> 1. **Inspect First, Build Safely:** Read the existing repository structure, `README.md`, `package.json`, `lib/connect/registry.ts`, model routing/fallback chains, settings components, and API routes before making changes so every new feature integrates seamlessly with existing conventions.
> 2. **Respect the Serverless vs. External Worker Split:** Because the frontend/orchestrator runs on Vercel (serverless, read-only filesystem, strict execution timeouts), keep the Next.js/Vercel layer lightweight. Offload heavy terminal execution, CLI binaries, sandboxes, and Python runtimes to external execution workers/tunnels or MCP bridges rather than bloating the Vercel bundle.
> 3. **Strict Zero-Cost, No-Credit-Card Policy:** Every dependency, storage layer, model endpoint, CLI integration, and RAG store you add must stay strictly within free-tier/open-source limits with zero paid subscriptions or credit-card requirements.
> 4. **Verify Free Models Online:** Before updating the model chain/list, check the official documentation/endpoints for **Mistral**, **Supernova Cloud**, **Experimental Lab**, and **DeepSeek** (plus any compatible free-tier aggregators if direct keys require paid credits) to verify which free models are accessible and add them cleanly using environment variables.
> 5. **Atomic, Well-Tested Commits:** Implement changes modularly, ensure TypeScript/build checks pass cleanly (`npm run build` / `tsc`), and update `README.md` and repository docs to reflect every addition.
>
> ### Goals
> * Upgrade **EDITH** (the hybrid AI agent) with **Connectors Mode** (`@` mention trigger, independent **Built-In Connectors Mode** and **Zapier Mode** toggles, Zapier registered in `lib/connect/registry.ts`, and per-connection enable/disable toggles with `Always` / `Ask` / `Blocked` permissions).
> * Upgrade the **Coding Agent** into a dedicated, sandboxed code-execution and self-healing retry loop.
> * Evolve the agent runtime into a **Hybrid SDK Architecture** combining the best capabilities of the listed open-source SDKs/ADKs on top of Vercel AI SDK without causing Vercel runtime conflicts.
> * Establish a **GitHub `skills/` folder** synced with **Cloudflare Worker edge storage** (with skill filtering) and integrate free CLIs (**Google CLI**, **NVIDIA CLI**, **Claude Code CLI**, etc.).
> * Implement a zero-cost **RAG system**, upgrade the full in-app UI to a modern mobile-first glassmorphism aesthetic, add **Local Brain** mode in Settings, evaluate compatible free **NVIDIA** resources, and wire in the new free-tier model API connections.
>
> ### Expected Results
> * A clean, production-ready pull request or commit series in the hybrid AI agent's GitHub repository that builds and deploys on Vercel without errors.
> * All 11 items in the Draft Plan below implemented, documented in `README.md`, and configurable via environment variables and in-app Settings without breaking existing mobile/web workflows.

---

## Implementation Plan (11 Tasks)

1. **Implement Connectors Mode (`@` Trigger & Auto-Discovery):**
   * Whenever the user types `@` in the chat input box, display a selectable menu of available built-in and external integrations/connectors.
   * When a connector is selected via `@`, pass explicit connector context so **EDITH** (the hybrid AI agent) accurately understands which connector to invoke.
   * Ensure **EDITH** can also autonomously identify and invoke enabled built-in and external connectors when no `@` tag is explicitly typed.

2. **Add Zapier Mode & Built-In Connectors Mode Inside Connectors Mode:**
   * Provide independent on/off toggles for **Zapier Mode** and **Built-In Connectors Mode** inside the Connectors UI/Settings:
     * **Both On:** **EDITH** can use integrations from both Built-In Connectors Mode and Zapier Mode.
     * **One On, One Off:** **EDITH** can only use integrations from the active sub-mode and is strictly blocked from the disabled sub-mode (e.g., turning off Zapier Mode blocks all Zapier connections while leaving Built-In Connectors available).
     * **Both Off:** **EDITH** cannot use any built-in or Zapier connections.

3. **Add Zapier to Built-In Connectors:**
   * Register **Zapier** inside the built-in connector registry (`lib/connect/registry.ts`) alongside existing integrations so Zapier is treated as a first-class, discoverable entry with standardized metadata, auth/webhook configuration, and tool schemas.

4. **Enable Individual On/Off Toggles & Permission Modes per Connection:**
   * Add an individual on/off switch for every saved connection so each integration can be toggled on or off independently without deleting its credentials or configuration.
   * Pair each connection with permission modes (`Always`, `Ask`, and `Blocked`) to govern when tools are permitted to execute.

5. **Configure EDITH Coding Agent Execution & Self-Healing Retry Loop:**
   * Update **EDITH's** coding agent so that whenever the user requests code, it spins up or connects to a terminal, sandbox, or execution environment as needed, executes the code, calls required CLIs, fetches needed skills, inspects runtime/compiler errors, applies fixes, and retries (up to a safe retry cap) until returning verified, working code.
   * Keep the coding agent strictly scoped to coding, environment/sandbox execution, debugging, and returning working code.

6. **Upgrade EDITH to a Hybrid SDK Architecture (Combine the Best Parts of Listed Free Open-Source SDKs/ADKs with Vercel AI SDK):**
   * Combine the strongest capabilities of all listed open-source SDKs/ADKs on top of **Vercel AI SDK** (using lightweight TypeScript/Next.js bridges for JS/TS packages and MCP/CLI/external worker bridges for Python packages so Vercel serverless limits are respected):
     1. **Vercel AI SDK (`ai`) — Apache 2.0 (Core Base Layer):** Unified streaming UI (`useChat` / RSC), typed Zod tool-calling loops (`ToolLoopAgent`), and multi-provider model routing across the frontend and Next.js backend.
     2. **Mastra (`@mastra/core` / `@mastra/ai-sdk`) — Apache 2.0:** Native TypeScript workflow engine on top of Vercel AI SDK, suspend/resume, memory primitives, supervisor routing, and MCP integration.
     3. **LangGraph (`@langchain/langgraph`) — MIT:** Stateful directed execution graphs, node/edge branching, persistent checkpointing, time-travel/retry loops, and first-class human-in-the-loop approval interrupts.
     4. **Model Context Protocol SDK (`@modelcontextprotocol/sdk`) — MIT:** Standardized client/server protocol bridge for connecting external tools, local/remote CLI runners, and skill registries across every SDK.
     5. **Google ADK (`@google/adk` / `google-adk`) — Apache 2.0:** Modular sequential/parallel/loop agent pipelines, native Gemini optimization, and clean MCP/tool composition.
     6. **Claude Agent SDK (`@anthropic-ai/claude-agent-sdk` / `claude-agent-sdk`) — MIT:** Hardened coding-agent execution harness, shell/file/edit tool patterns, subagent spawning, and permission hooks.
     7. **OpenAI Agents SDK (`@openai/agents` / `openai-agents`) — MIT:** Lightweight agent-to-agent handoffs, input/output guardrails, session primitives, and multi-provider adapters.
     8. **Eve (Vercel Workflow Agent Framework) — Apache 2.0:** File-based skills/tools organization and durable multi-step workflow execution across chat and background tasks.
     9. **Pydantic AI (`pydantic-ai`) — MIT:** Type-safe Python worker validation, dependency injection, and automatic schema-validated structured output retries.
     10. **Hugging Face `smolagents` — Apache 2.0:** Lightweight code-first Python execution loop where agents write and run Python actions directly.
     11. **CrewAI (`crewai`) — MIT:** Structured multi-agent role delegation, task handoffs, and collaborative team execution in Python worker flows.

7. **Create `skills/` Folder in GitHub Repo, Sync Skills & Add Cloudflare Worker Filtering + Free CLIs:**
   * Maintain a `skills/` folder in **EDITH's** GitHub repository as the canonical source and backup/fallback repository for all skills.
   * Sync skills from GitHub into **Cloudflare Worker edge storage** (e.g., Cloudflare KV/D1 backed by Worker routes) so **EDITH** reads and filters skills rapidly at the edge—loading only the specific skills relevant to the current task.
   * Integrate **Google CLI**, **NVIDIA CLI**, **Claude Code CLI**, and other free CLIs: embed lightweight wrappers directly where serverless-compatible, and configure reliable MCP/worker execution bridges where full CLI binaries must run in an external terminal/sandbox environment.

8. **Set Up RAG System, Upgrade Full In-App Interface & Update Repository Docs:**
   * **RAG System:** Build a zero-cost **RAG (Retrieval-Augmented Generation)** pipeline (inspired by NVIDIA RAG blueprints and open-source hybrid/reranked retrieval—supporting document ingestion, chunking, free-tier embeddings, vector storage, top-k retrieval, reranking, and source-grounded citations).
   * **Full In-App Interface Upgrade:** Upgrade **EDITH's** entire mobile/web UI with modern dark glassmorphism / translucent layers, subtle light-catcher borders, ambient color depth, bento-style layouts, smooth spring/motion-physics micro-interactions, accessible contrast controls, and fast mobile performance.
   * **Repository Documentation & README Updates:** Update all documentation files and `README.md` in the hybrid AI agent's GitHub repository to accurately document the new architecture, environment variables, modes, skills, and workflows.

9. **Local AI Model & "Local Brain" Mode in Settings:**
   * Support running local AI models (such as via Ollama on local hardware at zero cost) exposed via a secure tunnel/endpoint when **EDITH** runs on Vercel.
   * Add a dedicated **Local Brain** on/off toggle in **EDITH's** Settings and allow users to manually add local models to any agent's fallback chain:
     * **When Local Brain is OFF:** **EDITH** skips checking any local endpoint completely and routes immediately to cloud models in the chain.
     * **When Local Brain is ON:** **EDITH** checks the local endpoint first and automatically falls back to cloud models if the local machine/endpoint is offline.

10. **Check NVIDIA Skills, Blueprints, and Models:**
    * Inspect official NVIDIA resources (`nvidia.com` and `build.nvidia.com`) for compatible free-tier skills, RAG/agent blueprints, and NIM API models, and integrate compatible zero-cost options into **EDITH** (the hybrid AI agent).

11. **Add New Model API Connections (Mistral, Supernova Cloud, Experimental Lab & DeepSeek):**
    * Build new provider API connections in **EDITH** and wire environment variables in Vercel for **Mistral**, **Supernova Cloud**, **Experimental Lab**, and **DeepSeek**.
    * Check each provider online to verify which free models are accessible with those API keys (using free-tier endpoints/aggregators where needed to uphold the zero-cost rule) and add all verified free models into **EDITH's** model chain/list.
