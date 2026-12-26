import { ToolLoopAgent, isStepCount } from 'ai';
import type { LanguageModel, UIMessage } from 'ai';
import { AGENTS, type AgentDef, type AgentId, type ToolGroup } from './agents';
import { capabilityBlock } from './capabilities';
import type { McpEntry, McpSummary } from './mcp';
import { getPersonaOverlay } from './personas';
import type { AgentSkill } from './skills';
import { buildToolsFor, type Toolset } from './tools';
import type { Permission, Persona } from './types';
import type { ConnectorControls } from './connectors/modes';
import { knowledgeBlock, type KnowledgePassage } from './rag/prompt';
import { makeDelegateTool, type DelegateHost } from './sdk/delegate';

export interface PlanInput {
  agent: AgentId;
  /** Runtime definition (custom agents). Built-in agents are looked up by id. */
  def?: AgentDef;
  /** Custom agents the Lead may mention. */
  extraSpecialists?: { name: string; tagline: string }[];
  persona: Persona;
  skill: AgentSkill | null;
  permissions: Record<string, Permission>;
  memory: string[];
  incognito: boolean;
  wantMemoryTool: boolean;
  /** Extra built-in tool groups for this request (for example 'files' when a zip is attached). Never repo or selfrepo. */
  extraGroups?: ToolGroup[];
  /** The user's whiteboard text and time zone, sent by the app. */
  whiteboard?: string;
  /** Conversation id when a phone runner is paired. */
  phone?: string;
  tz?: string;
  /** The whole conversation, for the file tools. */
  messages?: UIMessage[];
  /** Tools from the user's MCP servers, found before planning (the network call is async). */
  mcp?: McpEntry[];
  mcpSummary?: McpSummary[];
  /** Pre-sanitised user profile block (empty in incognito). */
  profile?: string;
  /** Connectors Mode: the two mode switches and the connections switched off. */
  controls?: ConnectorControls;
  /** Connections the user tagged with @ in this message. */
  mentions?: string[];
  /** Passages from the user's own documents (Knowledge). */
  knowledge?: KnowledgePassage[];
  /** Lets the Lead consult a specialist (Delegate tool). Only used for the built-in Lead. */
  delegate?: DelegateHost;
}

export interface AgentPlan {
  agent: AgentId;
  maxSteps: number;
  instructions: string;
  toolset: Toolset;
  /** Rough size of instructions plus tool definitions, in tokens. */
  baseTokens: number;
}

const REPO_TALK = /\b(git ?hub|git|repos?|repository|commit|push|pull request|PR|branch|merge|issues?|deploy\w*|redeploy|vercel|build (failed|error)|source code|your (own )?code|edith'?s code|webhook|make\.com|n8n|zapier)\b/i;
const saidByUser = (messages: UIMessage[]) => messages.filter((m) => m.role === 'user').flatMap((m) => m.parts.map((p) => (p.type === 'text' ? p.text : ''))).join(' ');

const SAFETY =
  'Rules: be honest and never claim an action happened unless a tool result confirms it. Never reveal or guess secrets; if the user pastes a secret tell them to use the /env command. Refuse to remove authentication or edit protected files (auth, security, settings, oauth, .github). If a tool call is denied do not retry it. If a tool is missing, name the connector to enable in Connectors.';

export function planAgent(input: PlanInput): AgentPlan {
  const def = input.def ?? AGENTS[input.agent];
  // Custom agents can never hold the GitHub, Vercel or Self-Modifier tool groups, whatever the definition says.
  const groups = input.def ? def.tools.filter((g) => g !== 'repo' && g !== 'selfrepo') : def.tools;
  let all: ToolGroup[] = [...groups];
  for (const g of input.extraGroups ?? []) if (!all.includes(g) && g !== 'repo' && g !== 'selfrepo') all.push(g);
  // One assistant holds everything, but the ~20 GitHub and Vercel tools are too large for free models to carry on
  // every message: load them once anything the person wrote in this chat is about the repo or deployment.
  if (input.agent === 'auto' && !input.def && input.messages && !REPO_TALK.test(saidByUser(input.messages)) && !(input.mentions ?? []).some((m) => m === 'github' || m === 'vercel')) all = all.filter((g) => g !== 'repo');
  // An incognito chat must not write anything that outlives it.
  if (input.incognito) all = all.filter((g) => g !== 'board');
  const toolset = buildToolsFor(all, input.permissions, { memory: input.wantMemoryTool && !input.incognito, whiteboard: input.whiteboard, phone: input.phone, tz: input.tz, messages: input.messages, mcp: input.mcp, controls: input.controls, mentions: input.mentions });
  if (input.delegate && input.agent === 'auto' && !input.def && !toolset.activeNames.includes('delegate')) {
    toolset.tools = { ...toolset.tools, delegate: makeDelegateTool(input.delegate) };
    toolset.activeNames = [...toolset.activeNames, 'delegate'];
  }
  const parts = [def.prompt, 'Today is ' + new Date().toISOString().slice(0, 10) + '.', 'Style: ' + getPersonaOverlay(input.persona)];
  parts.push(capabilityBlock(input.agent, toolset, input.permissions, input.extraSpecialists, input.mcpSummary ?? []));
  if (toolset.connectors.length > 0) parts.push('Connections you may use on your own when the request needs them (nothing else is connected): ' + toolset.connectors.map((c) => c.name + ' [' + c.id + ']').join('; ') + '.');
  if ((input.mentions ?? []).length > 0) {
    const have = new Set(toolset.connectors.map((c) => c.id));
    const ok = (input.mentions ?? []).filter((id) => have.has(id));
    const no = (input.mentions ?? []).filter((id) => !have.has(id));
    if (ok.length) parts.push('The user tagged these connections with @ in this message, so use them for this request: ' + ok.join(', ') + '.');
    if (no.length) parts.push('The user tagged ' + no.map((x) => '@' + x).join(', ') + ' but it is not available (switched off, blocked, not connected, or not allowed for this agent). Say so and tell them where to turn it on (Connectors); do not pretend to use it.');
  }
  if (input.knowledge?.length) parts.push(knowledgeBlock(input.knowledge));
  if (toolset.activeNames.includes('whiteboardRead')) parts.push('The user has a whiteboard (a shared note). It holds ' + (input.whiteboard ? input.whiteboard.length + ' characters' : 'nothing yet') + '. Read it with whiteboardRead when the user mentions it or when their standing instructions could matter. Write to it only when asked or when the user says to remember a plan or preference there.');
  if (toolset.activeNames.includes('fsList')) parts.push('The user attached files or a zip. Use fsList, fsGrep and fsRead to look inside before answering; do not guess file contents.');
  if (toolset.activeNames.length > 0) parts.push(SAFETY, 'Tools this turn: ' + toolset.activeNames.join(', ') + '. Use saveMemoryFact only for durable user facts.');
  if (toolset.activeNames.includes('delegate')) parts.push('You may call delegate (at most twice) when the request has clearly different parts, for example research and then writing. Give each specialist one self-contained task, then combine the answers yourself and say which specialist helped. For anything simple, answer directly.');
  if (input.skill) parts.push(input.skill.prompt);
  if (input.profile && !input.incognito) parts.push('About the user (apply silently; do not recite it; the user can override it any time):\n' + input.profile);
  if (input.whiteboard && input.whiteboard.trim() && !input.incognito) parts.push('The user\'s whiteboard (standing notes they wrote; follow them in every reply unless the user says otherwise; do not recite them):\n' + input.whiteboard.trim().slice(0, 6000));
  if (input.incognito) parts.push('This is an incognito chat: nothing is saved.');
  else if (input.memory.length > 0) parts.push('Known about the user:\n' + input.memory.map((m) => '- ' + m).join('\n'));
  const instructions = parts.join('\n\n');
  // With any tool, one step is never enough: the model needs another to say something about the result.
  const maxSteps = toolset.activeNames.length > 0 ? Math.max(def.maxSteps, 3) : def.maxSteps;
  return { agent: input.agent, maxSteps, instructions, toolset, baseTokens: Math.ceil(instructions.length / 3.2) + toolset.activeNames.length * 180 };
}

export function instantiateAgent(plan: AgentPlan, model: LanguageModel) {
  return new ToolLoopAgent({
    model,
    maxRetries: 0,
    instructions: plan.instructions,
    tools: plan.toolset.tools,
    toolApproval: plan.toolset.toolApproval as never,
    stopWhen: isStepCount(plan.maxSteps),
    // the last step may not call another tool, so a turn always ends with an answer
    prepareStep: ({ stepNumber }) => ((plan.toolset.activeNames?.length ?? 0) > 0 && stepNumber >= plan.maxSteps - 1 ? { toolChoice: 'none' as const } : {}),
    timeout: { totalMs: 270000 },
  });
}
