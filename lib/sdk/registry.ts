// The 11 SDKs of the Hybrid SDK architecture (T40): what each one is, its license as checked on 2026-12-21,
// what EDITH really took from it, and where that lives. Base = Vercel AI SDK. Python packages never go into the
// Vercel bundle. A package is added to package.json only when it does a job the small native bridge cannot,
// stays free, and fits the free Vercel limits; otherwise the capability is built natively and the reason is written here.

export type SdkStatus = 'core' | 'native-bridge' | 'not-added' | 'external-worker';

export interface SdkEntry {
  id: string;
  name: string;
  package: string;
  runtime: 'ts' | 'python';
  license: string;
  /** Unpacked size in KB as reported by the registry on 2026-12-21 (0 = not measured). */
  sizeKb: number;
  status: SdkStatus;
  /** What EDITH uses from it. */
  adopted: string;
  /** Why the package itself is or is not in the bundle. */
  why: string;
  /** Where in the code. */
  where: string;
}

export const CHECKED_ON = '2026-12-21';

export const SDKS: SdkEntry[] = [
  { id: 'ai-sdk', name: 'Vercel AI SDK', package: 'ai', runtime: 'ts', license: 'Apache-2.0', sizeKb: 8723, status: 'core',
    adopted: 'Streaming UI, typed Zod tools, ToolLoopAgent, multi-provider routing with failover.',
    why: 'It is the base of EDITH.', where: 'lib/orchestrator.ts, lib/failover.ts, lib/tools/, app/api/chat/route.ts' },
  { id: 'mastra', name: 'Mastra', package: '@mastra/core', runtime: 'ts', license: 'Apache-2.0', sizeKb: 47258, status: 'native-bridge',
    adopted: 'Workflow steps, suspend/resume, supervisor routing (Delegate tool), memory primitives (Whiteboard already covers memory).',
    why: '47 MB unpacked is too heavy for a free-tier function and it brings its own storage layer; the needed workflow and supervisor patterns are small.',
    where: 'lib/sdk/flow.ts, lib/sdk/delegate.ts' },
  { id: 'langgraph', name: 'LangGraph', package: '@langchain/langgraph', runtime: 'ts', license: 'MIT', sizeKb: 4627, status: 'native-bridge',
    adopted: 'Stateful graphs, conditional edges, JSON checkpoints, time travel (rewind), human interrupts and resume, retry.',
    why: 'Its checkpointers need a durable database (open decision Q3); the Graph class gives the same checkpoint shape so a database can be plugged in later.',
    where: 'lib/sdk/flow.ts' },
  { id: 'mcp', name: 'MCP SDK', package: '@modelcontextprotocol/sdk', runtime: 'ts', license: 'MIT', sizeKb: 4408, status: 'native-bridge',
    adopted: 'Protocol bridge to the user\'s MCP servers (tool discovery and calls with approval).',
    why: 'The existing lib/mcp.ts speaks the HTTP protocol directly and stays small. T12 follow-up: move its URL guard to safe-fetch.',
    where: 'lib/mcp.ts, lib/mcpNames.ts' },
  { id: 'adk', name: 'Google ADK', package: '@google/adk', runtime: 'ts', license: 'Apache-2.0', sizeKb: 15576, status: 'native-bridge',
    adopted: 'Sequential, parallel and loop pipelines (sequence, parallel, loop combinators).',
    why: '15 MB for three small combinators; Gemini is already reached through @ai-sdk/google.',
    where: 'lib/sdk/flow.ts' },
  { id: 'claude-agent-sdk', name: 'Claude Agent SDK', package: '@anthropic-ai/claude-agent-sdk', runtime: 'ts', license: 'Anthropic Commercial Terms (not MIT)', sizeKb: 5427, status: 'not-added',
    adopted: 'Patterns only: permission hooks and plan/build modes (decide, planModeHook, denyInputHook). They feed T34 (coding agent).',
    why: 'Its license is Anthropic\'s Commercial Terms of Service, not MIT, and it needs a paid Anthropic account. EDITH is free-only (RULES section 2), so the package is not added.',
    where: 'lib/sdk/guard.ts' },
  { id: 'openai-agents', name: 'OpenAI Agents SDK', package: '@openai/agents', runtime: 'ts', license: 'MIT', sizeKb: 23, status: 'native-bridge',
    adopted: 'Handoffs with limits (checkHandoff), input/output guardrails (runGuardrails), the Lead-to-specialist Delegate tool.',
    why: 'The meta package is tiny but pulls @openai/agents-core and the OpenAI client; EDITH routes through the AI SDK providers instead, so only the patterns are used.',
    where: 'lib/sdk/guard.ts, lib/sdk/delegate.ts' },
  { id: 'eve', name: 'Eve (Vercel Workflow agent framework)', package: 'eve', runtime: 'ts', license: 'Apache-2.0 (per the plan; verify before adding)', sizeKb: 0, status: 'not-added',
    adopted: 'File-based skills and tools are already covered by the skills/ folder and findSkills tool (T41). Durable multi-step workflows wait for the durable storage decision (Q3) and the task engine (T21).',
    why: 'Eve and Vercel Workflow are built for durable runs; without a durable store they would add weight with nothing to persist. Revisit at T21.',
    where: 'claude/TODO.md T21' },
  { id: 'pydantic-ai', name: 'Pydantic AI', package: 'pydantic-ai', runtime: 'python', license: 'MIT', sizeKb: 0, status: 'external-worker',
    adopted: 'Schema-validated answers with retries: generateValidated for TypeScript, and the worker call for the Python original.',
    why: 'Python: runs only in the external worker, never in the Vercel bundle.', where: 'lib/sdk/structured.ts, lib/sdk/pyworker.ts' },
  { id: 'smolagents', name: 'Hugging Face smolagents', package: 'smolagents', runtime: 'python', license: 'Apache-2.0', sizeKb: 0, status: 'external-worker',
    adopted: 'Code-first action loop, only inside the external worker sandbox.',
    why: 'Python and it runs model-written code: it must stay in a separate sandbox and needs the owner\'s yes (Q1) before any use.', where: 'lib/sdk/pyworker.ts' },
  { id: 'crewai', name: 'CrewAI', package: 'crewai', runtime: 'python', license: 'MIT', sizeKb: 0, status: 'external-worker',
    adopted: 'Role delegation and task handoffs, only inside the external worker.',
    why: 'Python: runs only in the external worker.', where: 'lib/sdk/pyworker.ts' },
];

/** Problems with the registry itself (used by the unit test): empty = fine. */
export function registryProblems(list: SdkEntry[] = SDKS): string[] {
  const out: string[] = [];
  if (list.length !== 11) out.push('Expected 11 SDKs, found ' + list.length);
  const ids = new Set<string>();
  for (const s of list) {
    if (ids.has(s.id)) out.push('Duplicate id ' + s.id);
    ids.add(s.id);
    if (s.runtime === 'python' && s.status !== 'external-worker') out.push(s.id + ': a Python SDK must be an external worker');
    if (s.status === 'not-added' && !s.why) out.push(s.id + ': not-added needs a reason');
    if (!s.license || !s.adopted || !s.where) out.push(s.id + ': license, adopted and where are required');
  }
  return out;
}
