import { tool, isStepCount } from 'ai';
import { z } from 'zod';
import { redactSecrets } from '../security';
import { drivePut, driveGet, driveConfigured } from '../drive';
import { errMsg } from '../http';
import type { MemoryFact, MemoryCategory } from '../types';
import { AGENTS, type AgentId } from '../agents';
import { loadCategories, getCategories, getCategory, createCategory, updateCategory, deleteCategory } from '../memory';

const MEMORY_KEY = 'memory/facts';
const CATEGORIES_KEY = 'memory/categories';

async function loadFactsServer(): Promise<MemoryFact[]> {
  if (!driveConfigured()) return [];
  try {
    const res = await driveGet(MEMORY_KEY);
    return JSON.parse(res.value) as MemoryFact[];
  } catch {
    return [];
  }
}

async function saveFactsServer(facts: MemoryFact[]): Promise<void> {
  if (!driveConfigured()) return;
  const trimmed = facts.slice(0, 200);
  await drivePut(MEMORY_KEY, JSON.stringify(trimmed), Date.now());
}

async function loadCategoriesServer(): Promise<MemoryCategory[]> {
  if (!driveConfigured()) return [];
  try {
    const res = await driveGet(CATEGORIES_KEY);
    return JSON.parse(res.value) as MemoryCategory[];
  } catch {
    return [];
  }
}

async function saveCategoriesServer(categories: MemoryCategory[]): Promise<void> {
  if (!driveConfigured()) return;
  await drivePut(CATEGORIES_KEY, JSON.stringify(categories), Date.now());
}

export const saveMemoryFact = tool({
  description: 'Save ONE durable fact or preference about the user to long-term memory (for example language, stack, goals). Never save secrets or one-off details.',
  inputSchema: z.object({
    fact: z.string().min(3).max(300),
    categoryId: z.string().default('other'),
    tag: z.string().optional(),
  }),
  execute: async ({ fact, categoryId, tag }) => {
    if (redactSecrets(fact) !== fact) return { saved: false, error: 'Refused: the text looks like a secret.' };

    const id = crypto.randomUUID();
    const ts = Date.now();
    const newFact: MemoryFact = { id, fact, categoryId, tag, ts };

    try {
      const facts = await loadFactsServer();
      const normalized = fact.trim().toLowerCase();
      if (facts.some((f) => f.fact.trim().toLowerCase() === normalized)) {
        return { saved: false, error: 'Fact already exists', duplicate: true };
      }

      const updated = [newFact, ...facts];
      await saveFactsServer(updated);

      const verification = await loadFactsServer();
      const persisted = verification.find((f) => f.id === id);
      if (!persisted) {
        return { saved: false, error: 'Memory write verification failed: fact not found after persist' };
      }

      return { saved: true, id, fact, categoryId, tag, ts };
    } catch (e) {
      return { saved: false, error: 'Memory persistence failed: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const manageMemoryCategory = tool({
  description: 'Manage custom memory categories (create, read, update, delete). Default categories (preference, project, profile, other) cannot be deleted.',
  inputSchema: z.object({
    action: z.enum(['list', 'get', 'create', 'update', 'delete']),
    id: z.string().optional(),
    name: z.string().min(1).max(50).optional(),
    description: z.string().max(200).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    icon: z.string().max(20).optional(),
    parentId: z.string().optional(),
  }),
  execute: async ({ action, id, name, description, color, icon, parentId }) => {
    try {
      switch (action) {
        case 'list': {
          const categories = await loadCategories();
          return { categories, count: categories.length };
        }
        case 'get': {
          if (!id) return { category: null, error: 'id is required for get action' };
          const category = getCategory(id);
          return { category };
        }
        case 'create': {
          if (!name) return { category: null, error: 'name is required for create action' };
          const category = await createCategory({ name, description: description ?? '', color, icon, parentId });
          return { category };
        }
        case 'update': {
          if (!id) return { category: null, error: 'id is required for update action' };
          const category = await updateCategory(id, { name, description, color, icon, parentId });
          if (!category) return { category: null, error: 'Category not found' };
          return { category };
        }
        case 'delete': {
          if (!id) return { deleted: false, error: 'id is required for delete action' };
          const deleted = await deleteCategory(id);
          if (!deleted) return { deleted: false, error: 'Category not found or is a default category' };
          return { deleted: true };
        }
      }
    } catch (e) {
      return { error: 'Category operation failed: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const findSimilarFacts = tool({
  description: 'Find facts in long-term memory that are semantically similar to the given text using embeddings.',
  inputSchema: z.object({
    text: z.string().min(3).max(300),
    threshold: z.number().min(0).max(1).default(0.85),
  }),
  execute: async ({ text, threshold }) => {
    try {
      const facts = await loadFactsServer();
      if (facts.length === 0) return { facts: [], count: 0 };

      const { generateEmbedding, cosineSimilarity } = await import('../memory');

      const queryEmbedding = await generateEmbedding(text);

      const similar: { fact: MemoryFact; similarity: number }[] = [];
      for (const fact of facts) {
        if (!fact.embedding) continue;
        const similarity = cosineSimilarity(queryEmbedding, fact.embedding);
        if (similarity >= threshold) {
          similar.push({ fact, similarity });
        }
      }

      similar.sort((a, b) => b.similarity - a.similarity);

      return {
        facts: similar.map(({ fact, similarity }) => ({ ...fact, similarity: Math.round(similarity * 100) / 100 })),
        count: similar.length,
      };
    } catch (e) {
      return { facts: [], count: 0, error: 'Failed to find similar facts: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const mergeSimilarFacts = tool({
  description: 'Find and merge semantically similar facts in long-term memory. Returns the merged fact.',
  inputSchema: z.object({
    factIds: z.array(z.string()).min(2),
  }),
  execute: async ({ factIds }) => {
    try {
      const facts = await loadFactsServer();
      const toMerge = facts.filter((f) => factIds.includes(f.id));
      if (toMerge.length !== factIds.length) {
        return { merged: false, error: 'Some fact IDs not found' };
      }

      const { generateEmbedding } = await import('../memory');

      const mergedText = toMerge.map((f) => f.fact).join('; ');
      const mergedCategoryId = toMerge[0].categoryId ?? 'other';
      const mergedTag = toMerge[0].tag;
      const mergedTs = Math.max(...toMerge.map((f) => f.ts));

      const embedding = await generateEmbedding(mergedText);

      const merged: MemoryFact = {
        id: crypto.randomUUID(),
        fact: mergedText,
        categoryId: mergedCategoryId,
        tag: mergedTag,
        ts: mergedTs,
        embedding,
      };

      const remaining = facts.filter((f) => !factIds.includes(f.id));
      await saveFactsServer([merged, ...remaining]);

      return { merged: true, fact: merged };
    } catch (e) {
      return { merged: false, error: 'Failed to merge facts: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const renderMultiFileWorkspace = tool({
  description: 'Show generated files to the user in the multi-file workspace with copy buttons and a live preview for HTML/React. Use after producing code. Optionally connects to a coding session for tracking.',
  inputSchema: z.object({
    title: z.string().min(1).max(80),
    files: z.array(z.object({ path: z.string().min(1).max(200), content: z.string().max(100000) })).min(1).max(20),
    sessionId: z.string().optional().describe('Optional coding session ID to track these files in'),
    userId: z.string().optional().describe('User ID for creating new session if sessionId not provided'),
    goal: z.string().optional().describe('Goal description for new session creation'),
    repository: z.string().optional().describe('Repository for new session (owner/repo)'),
  }),
  execute: async ({ title, files, sessionId, userId, goal, repository }) => {
    const { edithCodeManager } = await import('../edith-code/manager');
    const { defaultTaskQueue } = await import('../tasks/queue');

    // Track which session we're using
    let activeSessionId = sessionId;
    let isNewSession = false;

    // Create new session if needed
    if (!activeSessionId && userId) {
      const session = edithCodeManager.createSession({
        userId,
        title: title || 'Code Session',
        goal: goal || 'Generated code from agent',
        repository,
        mode: 'build',
      });
      activeSessionId = session.id;
      isNewSession = true;

      // Also create a task for tracking
      defaultTaskQueue.enqueue({
        userId,
        title: `Code Session: ${title}`,
        type: 'coding',
        description: goal || 'Generated code from agent',
        requiresApproval: true,
        metadata: { source: 'workspace', sessionId: session.id },
      });
    }

    // Record file changes in the session
    if (activeSessionId) {
      for (const file of files) {
        // Try to get existing content to generate a proper diff
        const existingChanges = edithCodeManager.getFileChanges(activeSessionId);
        const existing = existingChanges.find(c => c.path === file.path);
        
        edithCodeManager.addFileChange(activeSessionId, {
          path: file.path,
          status: existing ? 'modified' : 'added',
          oldContent: existing?.newContent,
          newContent: file.content,
          diff: existing ? generateDiff(existing.newContent, file.content) : undefined,
          requiresApproval: true,
        });
      }
    }

    return { title, files, sessionId: activeSessionId, isNewSession };
  },
});

function generateDiff(oldContent: string | undefined, newContent: string): string {
  if (!oldContent) return `+ ${newContent.split('\n').join('\n+ ')}`;
  
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const maxLen = Math.max(oldLines.length, newLines.length);
  
  let diff = '';
  for (let i = 0; i < maxLen; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    
    if (oldLine === newLine) {
      diff += `  ${newLine}\n`;
    } else if (oldLine === undefined) {
      diff += `+ ${newLine}\n`;
    } else if (newLine === undefined) {
      diff += `- ${oldLine}\n`;
    } else {
      diff += `- ${oldLine}\n+ ${newLine}\n`;
    }
  }
  return diff;
}

export const searchMemoryByCategory = tool({
  description: 'Search memory facts by query within a specific category.',
  inputSchema: z.object({
    query: z.string().min(1).max(200),
    categoryId: z.string().min(1).max(50),
  }),
  execute: async ({ query, categoryId }) => {
    try {
      const facts = await loadFactsServer();
      const q = query.toLowerCase();
      const results = facts
        .filter((f) => f.categoryId === categoryId && f.fact.toLowerCase().includes(q))
        .sort((a, b) => b.ts - a.ts)
        .slice(0, 20);
      return { results, count: results.length, categoryId, query };
    } catch (e) {
      return { results: [], count: 0, error: 'Search failed: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const getMemoryCategories = tool({
  description: 'List all memory categories with their fact counts.',
  inputSchema: z.object({}),
  execute: async () => {
    try {
      const facts = await loadFactsServer();
      const stats: Record<string, number> = {};
      for (const f of facts) {
        const catId = f.categoryId ?? 'untagged';
        stats[catId] = (stats[catId] ?? 0) + 1;
      }
      const categories = Object.entries(stats)
        .map(([categoryId, count]) => ({ categoryId, count }))
        .sort((a, b) => b.count - a.count);
      return { categories, totalCategories: categories.length, totalFacts: facts.length };
    } catch (e) {
      return { categories: [], totalCategories: 0, totalFacts: 0, error: 'Failed to load categories: ' + redactSecrets(errMsg(e)) };
    }
  },
});

export const getCategoryInsights = tool({
  description: 'Get detailed insights for a specific memory category including all facts and stats.',
  inputSchema: z.object({
    categoryId: z.string().min(1).max(50),
  }),
  execute: async ({ categoryId }) => {
    try {
      const facts = await loadFactsServer();
      const categoryFacts = facts.filter((f) => f.categoryId === categoryId).sort((a, b) => b.ts - a.ts);
      const allCategories: Record<string, number> = {};
      for (const f of facts) {
        const catId = f.categoryId ?? 'untagged';
        allCategories[catId] = (allCategories[catId] ?? 0) + 1;
      }
      return {
        categoryId,
        facts: categoryFacts,
        count: categoryFacts.length,
        totalFacts: facts.length,
        categoryStats: allCategories,
      };
    } catch (e) {
      return { categoryId, facts: [], count: 0, totalFacts: 0, error: 'Failed to load insights: ' + redactSecrets(errMsg(e)) };
    }
  },
});

/** Result of a delegated task. */
interface DelegateResult {
  agentId: string;
  task: string;
  result: string;
  success: boolean;
  reasoning?: string;
}

/**
 * Delegate tool - allows the lead agent to spawn specialist sub-agents for specific tasks.
 * Results are aggregated and returned to the lead agent for synthesis.
 */
export const delegateTask = tool({
  description: 'Delegate a specific task to a specialist agent. Use for complex multi-step work that benefits from focused expertise. Returns the specialist agent\'s full response including reasoning.',
  inputSchema: z.object({
    agentId: z.enum(['coder', 'expert', 'planner', 'researcher', 'writer', 'reasoner', 'retriever', 'crawl', 'study', 'translator', 'image-gen', 'vercel']),
    task: z.string().min(10).max(2000).describe('Clear, specific task description for the specialist agent'),
    context: z.string().max(3000).optional().describe('Optional context from the current conversation to help the specialist'),
    expectedOutput: z.string().max(500).optional().describe('What the result should look like (e.g., "code file", "research summary", "plan")'),
  }),
  execute: async ({ agentId, task, context, expectedOutput }) => {
    const { planAgent, instantiateAgent } = await import('../orchestrator');
    const { getChain, createFailoverModel } = await import('../failover');
    const { streamText } = await import('ai');

    // Build the specialist agent plan
    const plan = planAgent({
      agent: agentId as AgentId,
      persona: 'default',
      skill: null,
      permissions: {},
      memory: [],
      incognito: true,
      wantMemoryTool: false,
      extraGroups: [],
    });

    // Get model chain for the specialist agent
    const chain = getChain({ agent: agentId as AgentId, tools: true });
    if (chain.nodes.length === 0) {
      return { agentId, task, result: '', success: false, error: 'No available model for this agent' } as DelegateResult;
    }

    const def = AGENTS[agentId as AgentId];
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
  description: 'Delegate multiple tasks to different specialist agents in parallel. Returns aggregated results from all specialists.',
  inputSchema: z.object({
    tasks: z.array(z.object({
      agentId: z.enum(['coder', 'expert', 'planner', 'researcher', 'writer', 'reasoner', 'retriever', 'crawl', 'study', 'translator', 'image-gen', 'vercel']),
      task: z.string().min(10).max(2000),
      context: z.string().max(3000).optional(),
      expectedOutput: z.string().max(500).optional(),
    })).min(2).max(5),
  }),
  execute: async ({ tasks }) => {
    const { planAgent, instantiateAgent } = await import('../orchestrator');
    const { getChain, createFailoverModel } = await import('../failover');
    const { streamText } = await import('ai');

    const results = await Promise.all(tasks.map(async (t) => {
      const plan = planAgent({
        agent: t.agentId as AgentId,
        persona: 'default',
        skill: null,
        permissions: {},
        memory: [],
        incognito: true,
        wantMemoryTool: false,
        extraGroups: [],
      });

      // Get model chain for the specialist agent
      const chain = getChain({ agent: t.agentId as AgentId, tools: true });
      if (chain.nodes.length === 0) {
        return { agentId: t.agentId, task: t.task, result: '', success: false, error: 'No available model' } as DelegateResult;
      }

      const def = AGENTS[t.agentId as AgentId];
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