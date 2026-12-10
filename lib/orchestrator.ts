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
import type { Permission, Persona } from './types';
import { buildToolsFor } from './tools';
import { getAgent, listAgents, canRouteTo, AgentId, ToolGroup } from './agents';
import { requireAuth } from './auth';
import { streamText } from 'ai';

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

const TOOL_OBJECTS: Record<string, Tool> = collectTools(
  githubTools, 
  vercelTools, 
  webTools, 
  coreTools, 
  imageTools, 
  studyTools, 
  hookTools,
  // Delegate tools from coreTools
  { delegateTask: coreTools.delegateTask, delegateParallel: coreTools.delegateParallel }
);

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
    case 'research': return ['deepResearch', 'quickResearch', 'verifyClaims', 'multiSearch', 'readPage'];
    case 'delegate': return ['delegateTask', 'delegateParallel'];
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
  /** User ID for tracking coding sessions and workspace. */
  userId?: string;
  /** Extra built-in tool groups for this request (for example 'files' when a zip is attached). Never repo or selfrepo. */
  extraGroups?: ToolGroup[];
  /** The user's whiteboard text and time zone, sent by the app. */
  whiteboard?: string;
  tz?: string;
  /** The whole conversation, for the file tools. */
  messages?: any[];
  /** Tools from the user's MCP servers, found before planning (the network call is async). */
  mcp?: any[];
  mcpSummary?: any[];
  /** Pre-sanitised user profile block (empty in incognito). */
  profileSanitised?: string;
}

const SAFETY =
  'Rules: be honest and never claim an action happened unless a tool result confirms it. Never reveal or guess secrets; if the user pastes a secret tell them to use the /env command. Refuse to remove authentication or edit protected files (auth, security, settings, oauth, .github). If a tool call is denied do not retry it. If a tool is missing, name the connector to enable in Connectors.';

const CHAIN_OF_THOUGHT = `
REASONING FRAMEWORK: Think step by step using structured blocks. Output your reasoning in these XML tags before your final answer:

<analysis>
Break down the user's request. Identify: core task, constraints, required tools, potential challenges, and success criteria.
</analysis>

<plan>
Outline your approach: which tools to use, in what order, and why. For complex tasks, consider delegating to specialists via delegateTask/delegateParallel.
</plan>

<execution>
Execute your plan. Call tools as needed. After each tool result, briefly assess: did it work? what did I learn? adjust if needed.
</execution>

<reflection>
Verify the result against the original request. Check for completeness, accuracy, and any gaps. Note what you would do differently next time.
</reflection>

IMPORTANT: 
- Always use these blocks for multi-step tasks (maxSteps > 2)
- For simple queries, you may skip to execution
- Delegation: if a task needs deep expertise (coding, research, planning), use delegateTask to spawn a specialist
- Self-correction: if a tool fails or gives unexpected results, acknowledge it in reflection and retry with adjusted approach
- Show reasoning progressively - the user sees your thought process in real-time
`;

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
  // Add delegate tools for agents with 'delegate' tool group
  if (def.tools?.includes('delegate')) {
    wanted.add('delegateTask');
    wanted.add('delegateParallel');
  }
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
  
  // Add chain-of-thought reasoning for agents with multi-step capability
  if (def.maxSteps > 2) {
    parts.push(CHAIN_OF_THOUGHT);
  }
  
  if (input.skill?.prompt) parts.push(input.skill.prompt);
  if (input.profile && !input.incognito) parts.push('About the user (apply silently; do not recite it; the user can override it any time):\n' + input.profile);
  if (input.incognito) parts.push('This is an incognito chat: nothing is saved.');
  else if (input.memory && input.memory.length > 0) parts.push('Known about the user:\n' + input.memory.map((m) => '- ' + m).join('\n'));
  
  // Add userId context for coding session tracking
  if (input.userId && !input.incognito) {
    parts.push(`User ID: ${input.userId} (include this when calling renderMultiFileWorkspace to track files in coding sessions)`);
  }
  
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

/**
 * Self-correction is handled through the agent's chain-of-thought instructions.
 * The CHAIN_OF_THOUGHT constant includes self-correction guidance in the <reflection> block.
 * Agents with maxSteps > 2 automatically receive this framework.
 * 
 * For advanced self-correction, the leader agent can use delegateTask to spawn
 * a specialist agent to review and fix issues.
 */

export interface SelfCorrectionConfig {
  maxCorrections: number;
  enableForAgents: AgentId[];
}

/**
 * Streaming reasoning types for real-time reasoning display.
 */
export interface ReasoningBlock {
  type: 'analysis' | 'plan' | 'execution' | 'reflection' | 'correction';
  content: string;
  timestamp: number;
}

/**
 * Extract reasoning blocks from streaming text.
 * Yields blocks as they complete (when closing tag is found).
 */
export function* extractReasoningBlocks(text: string): Generator<ReasoningBlock, void, unknown> {
  const blockTypes = ['analysis', 'plan', 'execution', 'reflection', 'correction'] as const;
  
  for (const blockType of blockTypes) {
    const regex = new RegExp(`<${blockType}>([\\s\\S]*?)</${blockType}>`, 'g');
    let match;
    while ((match = regex.exec(text)) !== null) {
      yield {
        type: blockType,
        content: match[1].trim(),
        timestamp: Date.now(),
      };
    }
  }
}

/**
 * Parse reasoning blocks from complete text.
 * Returns all blocks found, sorted by appearance order.
 */
export function parseReasoningBlocks(text: string): ReasoningBlock[] {
  const blocks: ReasoningBlock[] = [];
  const blockTypes = ['analysis', 'plan', 'execution', 'reflection', 'correction'] as const;
  
  for (const blockType of blockTypes) {
    const regex = new RegExp(`<${blockType}>([\\s\\S]*?)</${blockType}>`, 'g');
    let match;
    while ((match = regex.exec(text)) !== null) {
      blocks.push({
        type: blockType,
        content: match[1].trim(),
        timestamp: Date.now(),
      });
    }
  }
  
  // Sort by position in text
  blocks.sort((a, b) => text.indexOf(`<${a.type}>`) - text.indexOf(`<${b.type}>`));
  return blocks;
}

/**
 * Create a streaming transform that emits reasoning blocks as they complete.
 * For use with AI SDK's streamText or createAgentUIStreamResponse.
 */
export function createReasoningStream() {
  let buffer = '';
  const emittedBlocks = new Set<string>();
  
  return new TransformStream<string, ReasoningBlock>({
    transform(chunk, controller) {
      buffer += chunk;
      
      // Check for completed blocks
      const blockTypes = ['analysis', 'plan', 'execution', 'reflection', 'correction'] as const;
      
      for (const blockType of blockTypes) {
        const openTag = `<${blockType}>`;
        const closeTag = `</${blockType}>`;
        const openIndex = buffer.indexOf(openTag);
        
        if (openIndex !== -1) {
          const closeIndex = buffer.indexOf(closeTag, openIndex);
          if (closeIndex !== -1) {
            const content = buffer.slice(openIndex + openTag.length, closeIndex).trim();
            const blockKey = `${blockType}:${content.substring(0, 50)}`;
            
            if (!emittedBlocks.has(blockKey)) {
              emittedBlocks.add(blockKey);
              controller.enqueue({
                type: blockType,
                content,
                timestamp: Date.now(),
              });
            }
            
            // Remove processed portion from buffer
            buffer = buffer.slice(closeIndex + closeTag.length);
          }
        }
      }
    },
    flush(controller) {
      // Check for any remaining completed blocks in buffer
      const blockTypes = ['analysis', 'plan', 'execution', 'reflection', 'correction'] as const;
      
      for (const blockType of blockTypes) {
        const openTag = `<${blockType}>`;
        const closeTag = `</${blockType}>`;
        const openIndex = buffer.indexOf(openTag);
        
        if (openIndex !== -1) {
          const closeIndex = buffer.indexOf(closeTag, openIndex);
          if (closeIndex !== -1) {
            const content = buffer.slice(openIndex + openTag.length, closeIndex).trim();
            const blockKey = `${blockType}:${content.substring(0, 50)}`;
            
            if (!emittedBlocks.has(blockKey)) {
              controller.enqueue({
                type: blockType,
                content,
                timestamp: Date.now(),
              });
            }
          }
        }
      }
    },
  });
}
