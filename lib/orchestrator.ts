import { ToolLoopAgent, isStepCount, tool } from 'ai';
import type { LanguageModel, Tool } from 'ai';
import { CONNECTORS } from './connectors/registry';
import { getPersonaOverlay } from './personas';
import * as githubTools from './tools/github';
import * as vercelTools from './tools/vercel';
import * as webTools from './tools/web';
import * as coreTools from './tools/core';
import * as imageTools from './tools/image';
import * as studyTools from './tools/study';
import * as hookTools from './tools/webhook';
import { SELF_MOD_TOOLS } from './tools/selfmod';
import { typescriptToolDefs } from './tools/typescript';
import { codeToolDefs } from './tools/code';
import type { Permission, Persona } from './types';
import { buildToolsFor } from './tools';
import { getAgent, listAgents, canRouteTo, AgentId } from './agents';
import { requireAuth } from './auth';

interface OrchestratorOpts {
  agentId?: string;
  userId: string;
}

export class Orchestrator {
  private agentId: string;
  private userId: string;

  constructor(opts: OrchestratorOpts) {
    this.agentId = opts.agentId ?? 'auto';
    this.userId = opts.userId;
  }

  async run(messages: any[], req?: Request) {
    if (req) {
      const denied = requireAuth(req);
      if (denied) throw denied;
    }

    const agentDef = getAgent(this.agentId as AgentId);
    const tools = buildToolsFor({
      agentId: this.agentId as AgentId,
      askAll: agentDef.askAll ?? false,
    });

    return {
      agent: agentDef,
      tools: tools.map((t) => t.name),
      requiresApproval: agentDef.askAll ?? false,
    };
  }
}

export function getAvailableAgents() {
  return listAgents().map((a) => ({
    ...a,
    autoSelectable: canRouteTo(a.id),
  }));
}

export function isAutoSelectable(agentId: string): boolean {
  return canRouteTo(agentId as AgentId);
}

// ---------------------------------------------------------------------------
// Agent planning: system instructions + the tools one agent may use this turn.
// ---------------------------------------------------------------------------

type Approval = 'user-approval' | undefined;

/** Every AI SDK tool object the app ships, keyed by its export name (the name used in connectors/registry). */
function collectTools(...mods: Record<string, unknown>[]): Record<string, Tool> {
  const out: Record<string, Tool> = {};
  for (const m of mods) {
    for (const [name, v] of Object.entries(m)) {
      if (v && typeof v === 'object' && 'execute' in v && 'inputSchema' in v) out[name] = v as Tool;
    }
  }
  return out;
}

const TOOL_OBJECTS: Record<string, Tool> = collectTools(githubTools, vercelTools, webTools, coreTools, imageTools, studyTools, hookTools);

/** Registry lookup: tool name -> owning connector id and declared risk. */
const REGISTRY = new Map<string, { connector: string; risk: 'read' | 'write' | 'critical' }>();
for (const c of CONNECTORS) for (const t of c.tools) if (!REGISTRY.has(t.name)) REGISTRY.set(t.name, { connector: c.id, risk: t.risk });

function connectorTools(id: string): string[] {
  return CONNECTORS.find((c) => c.id === id)?.tools.map((t) => t.name) ?? [];
}

/** Tool names per tool group, as declared on each agent in lib/agents.ts. */
function namesForGroup(group: string, memory: boolean): string[] {
  switch (group) {
    case 'repo': return connectorTools('github');
    case 'selfrepo': return ['listRepoFiles', 'readRepoFile'];
    case 'web': return connectorTools('web');
    case 'image': return ['generateImageTool'];
    case 'study': return ['makeQuiz', 'makeFlashcards'];
    case 'workspace': return memory ? ['renderMultiFileWorkspace', 'saveMemoryFact'] : ['renderMultiFileWorkspace'];
    default: return [];
  }
}

export interface PlanToolset {
  activeNames: string[];
  tools: Record<string, Tool>;
  toolApproval: Record<string, Approval>;
}

export interface AgentPlan {
  agent: AgentId;
  instructions: string;
  toolset: PlanToolset;
  baseTokens: number;
}

export interface PlanInput {
  agent: AgentId;
  persona?: Persona;
  skill?: { prompt?: string } | null;
  permissions?: Record<string, Permission>;
  memory?: string[];
  incognito?: boolean;
  wantMemoryTool?: boolean;
  profile?: string;
}

const SAFETY =
  'Rules: be honest and never claim an action happened unless a tool result confirms it. Never reveal or guess secrets; if the user pastes a secret tell them to use the /env command. Refuse to remove authentication or edit protected files (auth, security, settings, oauth, .github). If a tool call is denied do not retry it. If a tool is missing, name the connector to enable in Connectors.';

function buildToolset(input: PlanInput): PlanToolset {
  const def = getAgent(input.agent);
  const permissions = input.permissions ?? {};
  const memory = Boolean(input.wantMemoryTool && !input.incognito);
  const tools: Record<string, Tool> = {};
  const toolApproval: Record<string, Approval> = {};

  const add = (name: string, t: Tool, risk: 'read' | 'write' | 'critical', permission: Permission | undefined, alwaysAsk = false) => {
    if (permission === 'blocked' || tools[name]) return;
    const ask = alwaysAsk || def.askAll === true || risk === 'critical' || permission === 'ask' || (risk === 'write' && permission !== 'always');
    tools[name] = t;
    toolApproval[name] = ask ? 'user-approval' : undefined;
  };

  // Tool objects (GitHub, web, Vercel, memory, images, study...)
  const wanted = new Set<string>();
  for (const group of def.tools ?? []) for (const n of namesForGroup(group, memory)) wanted.add(n);
  if (memory) wanted.add('saveMemoryFact'); // 'auto' has no tool groups but may still save a remembered fact
  if (def.id === 'vercel' || def.id === 'oneforall') for (const n of connectorTools('vercel')) wanted.add(n);
  if (def.id === 'oneforall') for (const n of connectorTools('zapier')) wanted.add(n);
  for (const name of wanted) {
    const t = TOOL_OBJECTS[name];
    if (!t) continue;
    const reg = REGISTRY.get(name);
    const risk = reg?.risk ?? (name === 'generateImageTool' ? 'write' : 'read');
    add(name, t, risk, reg ? permissions[reg.connector] : undefined);
  }

  // Self-modifier tools: always behind approval.
  if (def.id === 'selfmod' || def.id === 'oneforall') {
    for (const [name, t] of Object.entries(SELF_MOD_TOOLS)) add(name, t, 'critical', permissions.github, true);
  }

  // Plain definitions (TypeScript checker, sandboxed code runner).
  const plain = [...((def.tools ?? []).includes('typescript') ? typescriptToolDefs : []), ...((def.tools ?? []).includes('code') ? codeToolDefs : [])];
  for (const d of plain as unknown as { name: string; description: string; inputSchema: never; fn: (args: never) => Promise<unknown>; requiresApproval?: boolean }[]) {
    const t = tool({ description: d.description, inputSchema: d.inputSchema, execute: async (args: never) => d.fn(args) } as never) as Tool;
    add(d.name, t, d.requiresApproval ? 'write' : 'read', undefined, d.requiresApproval === true);
  }

  return { activeNames: Object.keys(tools), tools, toolApproval };
}

export function planAgent(input: PlanInput): AgentPlan {
  const def = getAgent(input.agent);
  const toolset = buildToolset(input);
  const parts = [
    'You are EDITH, a capable, honest AI assistant. Be clear and direct; answer simple questions briefly and warmly; use tools only when they help.',
    'You are the ' + def.name + ' agent: ' + def.tagline + '.',
    'Today is ' + new Date().toISOString().slice(0, 10) + '.',
    'Style: ' + getPersonaOverlay(input.persona ?? 'default'),
  ];
  if (toolset.activeNames.length > 0) parts.push(SAFETY, 'Tools this turn: ' + toolset.activeNames.join(', ') + '. Use saveMemoryFact only for durable user facts.');
  if (input.skill?.prompt) parts.push(input.skill.prompt);
  if (input.profile && !input.incognito) parts.push('About the user (apply silently; do not recite it; the user can override it any time):\n' + input.profile);
  if (input.incognito) parts.push('This is an incognito chat: nothing is saved.');
  else if (input.memory && input.memory.length > 0) parts.push('Known about the user:\n' + input.memory.map((m) => '- ' + m).join('\n'));
  const instructions = parts.join('\n\n');
  return { agent: input.agent, instructions, toolset, baseTokens: Math.ceil(instructions.length / 3.2) + toolset.activeNames.length * 180 };
}

/** Build the agent object that createAgentUIStreamResponse() streams from. */
export function instantiateAgent(plan: AgentPlan, model: LanguageModel) {
  const def = getAgent(plan.agent);
  return new ToolLoopAgent({
    model,
    maxRetries: 0,
    instructions: plan.instructions,
    tools: plan.toolset.tools,
    toolApproval: plan.toolset.toolApproval as never,
    stopWhen: isStepCount(def.maxSteps),
    timeout: { totalMs: 270000 },
  });
}
