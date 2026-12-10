import { tool } from 'ai';
import { z } from 'zod';
import { isStepCount } from 'ai';
import { AGENTS, type AgentId, type AgentDef, effectiveChain } from '../../agents';
import { planAgent, instantiateAgent } from '../../orchestrator';
import { getChain, createFailoverModel } from '../../failover';
import { streamText } from 'ai';
import { normalizeCustomAgents, type CustomAgent, customToDef } from '../../custom';

/** Result of a delegated task. */
interface DelegateResult {
  agentId: string;
  task: string;
  result: string;
  success: boolean;
  reasoning?: string;
}

/**
 * Get the agent definition (builtin or custom)
 */
async function getAgentDef(agentId: string, customAgents: CustomAgent[]): Promise<AgentDef | null> {
  // Check builtin agents first
  if (agentId in AGENTS) {
    return AGENTS[agentId as keyof typeof AGENTS];
  }
  
  // Check custom agents
  const customAgent = customAgents.find(c => c.id === agentId);
  if (customAgent) {
    // Only allow if leadMayUse is true
    if (!customAgent.leadMayUse) {
      return null;
    }
    return customToDef(customAgent);
  }
  
  return null;
}

/**
 * Get model chain for any agent (builtin or custom)
 */
async function getAgentChain(agentId: string, customAgents: CustomAgent[]) {
  const def = await getAgentDef(agentId, customAgents);
  if (!def) return { nodes: [] };
  
  const chain = getChain({ agent: def.id as any, tools: true });
  return chain;
}

/**
 * Load custom agents from settings
 */
async function loadCustomAgents(): Promise<CustomAgent[]> {
  const { getSettings } = await import('@/lib/settings-server');
  const settings = await getSettings();
  return normalizeCustomAgents(settings.customAgents);
}

/**
 * Create agent schema that includes both builtin and custom agents
 */
function createAgentSchema(customAgents: CustomAgent[]) {
  const builtinIds = Object.keys(AGENTS) as string[];
  const customIds = customAgents.filter(c => c.leadMayUse).map(c => c.id);
  const allIds = [...builtinIds, ...customIds];
  
  return z.enum(allIds as [string, ...string[]]);
}

/**
 * Delegate tool - allows the lead agent to spawn specialist sub-agents for specific tasks.
 * Results are aggregated and returned to the lead agent for synthesis.
 */
export const delegateTask = tool({
  description: 'Delegate a specific task to a specialist agent. Use for complex multi-step work that benefits from focused expertise. Returns the specialist agent\'s full response including reasoning. Supports both built-in agents (coder, expert, planner, researcher, writer, reasoner, retriever, crawl, study, translator, image-gen, vercel) and custom agents (custom:my-agent) created by the user.',
  inputSchema: z.object({
    agentId: z.string().describe('Agent ID (builtin: coder, expert, planner, researcher, writer, reasoner, retriever, crawl, study, translator, image-gen, vercel) or custom agent (custom:my-agent)'),
    task: z.string().min(10).max(2000).describe('Clear, specific task description for the specialist agent'),
    context: z.string().max(3000).optional().describe('Optional context from the current conversation to help the specialist'),
    expectedOutput: z.string().max(500).optional().describe('What the result should look like (e.g., "code file", "research summary", "plan")'),
  }),
  execute: async ({ agentId, task, context, expectedOutput }) => {
    const customAgents = await loadCustomAgents();
    
    // Validate agent exists and is allowed
    const def = await getAgentDef(agentId, customAgents);
    if (!def) {
      return { agentId, task, result: '', success: false, error: 'Agent not found or not allowed for delegation' } as DelegateResult;
    }
    
    const chain = await getAgentChain(agentId, customAgents);
    if (chain.nodes.length === 0) {
      return { agentId, task, result: '', success: false, error: 'No available model for this agent' } as DelegateResult;
    }

    // Build plan for the specialist agent
    const plan = planAgent({
      agent: def.id as AgentId,
      persona: 'default',
      skill: null,
      permissions: {},
      memory: [],
      incognito: true,
      wantMemoryTool: false,
      extraGroups: [],
    });

    const model = createFailoverModel(chain.nodes, { effort: def.effort, ttftMs: def.ttftMs });

    // Build specialist instructions with chain-of-thought
    const specialistInstructions = `${plan.instructions}

SPECIALIST MODE: You are a delegated specialist agent. Focus entirely on the assigned task.
TASK: ${task}
${context ? `CONTEXT FROM LEAD AGENT:\n${context}` : ''}
${expectedOutput ? `EXPECTED OUTPUT: ${expectedOutput}` : ''}

Think step by step. Use structured reasoning blocks:
<analysis>Break down the task and identify key requirements</analysis>
<plan>Outline your approach and steps</plan>
<execution>Execute the plan, using tools as needed</execution>
<reflection>Verify results and note any issues</reflection>

Provide your final answer after the reasoning blocks.`;

    const agent = instantiateAgent({ ...plan, instructions: specialistInstructions }, model);

    // Run the specialist agent
    const result = await streamText({
      model,
      system: specialistInstructions,
      messages: [{ role: 'user', content: task }],
      tools: plan.toolset.tools,
      toolChoice: 'auto',
      stopWhen: isStepCount(8),
    });

    // Collect the full response
    let fullText = '';
    let reasoning = '';
    for await (const chunk of result.textStream) {
      fullText += chunk;
    }

    // Extract reasoning blocks if present
    const reasoningMatch = fullText.match(/<analysis>([\s\S]*?)<\/analysis>/) ||
                          fullText.match(/<plan>([\s\S]*?)<\/plan>/) ||
                          fullText.match(/<execution>([\s\S]*?)<\/execution>/) ||
                          fullText.match(/<reflection>([\s\S]*?)<\/reflection>/);
    if (reasoningMatch) {
      reasoning = reasoningMatch[1].trim();
    }

    return {
      agentId,
      task,
      result: fullText,
      success: true,
      reasoning,
    } as DelegateResult;
  },
});

/**
 * Delegate multiple tasks in parallel to different specialists.
 * Use when you need multiple perspectives or parallel workstreams.
 */
export const delegateParallel = tool({
  description: 'Delegate multiple tasks to different specialist agents in parallel. Returns aggregated results from all specialists. Supports both built-in agents and custom agents (custom:my-agent).',
  inputSchema: z.object({
    tasks: z.array(z.object({
      agentId: z.string().describe('Agent ID (builtin or custom:my-agent)'),
      task: z.string().min(10).max(2000),
      context: z.string().max(3000).optional(),
      expectedOutput: z.string().max(500).optional(),
    })).min(2).max(5),
  }),
  execute: async ({ tasks }) => {
    const customAgents = await loadCustomAgents();
    
    const results = await Promise.all(tasks.map(async (t) => {
      const def = await getAgentDef(t.agentId, customAgents);
      if (!def) {
        return { agentId: t.agentId, task: t.task, result: '', success: false, error: 'Agent not found or not allowed' } as DelegateResult;
      }
      
      const chain = await getAgentChain(t.agentId, customAgents);
      if (chain.nodes.length === 0) {
        return { agentId: t.agentId, task: t.task, result: '', success: false, error: 'No available model' } as DelegateResult;
      }

      const plan = planAgent({
        agent: def.id as AgentId,
        persona: 'default',
        skill: null,
        permissions: {},
        memory: [],
        incognito: true,
        wantMemoryTool: false,
        extraGroups: [],
      });

      const model = createFailoverModel(chain.nodes, { effort: def.effort, ttftMs: def.ttftMs });

      const specialistInstructions = `${plan.instructions}

SPECIALIST MODE: You are a delegated specialist agent running in parallel.
TASK: ${t.task}
${t.context ? `CONTEXT:\n${t.context}` : ''}
${t.expectedOutput ? `EXPECTED OUTPUT: ${t.expectedOutput}` : ''}

Think step by step using structured reasoning blocks.`;

      const result = await streamText({
        model,
        system: specialistInstructions,
        messages: [{ role: 'user', content: t.task }],
        tools: plan.toolset.tools,
        toolChoice: 'auto',
        stopWhen: isStepCount(6),
      });

      let fullText = '';
      for await (const chunk of result.textStream) {
        fullText += chunk;
      }

      return {
        agentId: t.agentId,
        task: t.task,
        result: fullText,
        success: true,
      } as DelegateResult;
    }));

    return { results, count: results.length };
  },
});