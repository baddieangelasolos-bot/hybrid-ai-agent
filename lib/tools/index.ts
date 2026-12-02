import { tool } from 'ai';
import { z } from 'zod';
import type { Tool } from 'ai';
import { getAgent, type AgentId, type ToolGroup } from '../agents';
import { errMsg } from '../http';
import type { Permission } from '../types';
import { validateDestination } from '../safe-fetch';
import { ingestRepo } from '../agents/git-ingest';
import {
  getGitHubMe,
  listRepoFiles,
  readRepoFile,
  pushToGitHubRepo,
  createGitHubBranch,
  manageGitHubIssue,
  manageGitHubPullRequest,
} from './github';
import { webSearch, readWebPage } from './web';
import { generateImageTool } from './image';
import { makeQuiz, makeFlashcards } from './study';
import { saveMemoryFact, renderMultiFileWorkspace } from './core';
import { callWebhookConnector } from './webhook';
import { SELF_MOD_TOOLS } from './selfmod';
import { typescriptToolDefs } from './typescript';
import { codeToolDefs } from './code';

export type ToolSet = Record<string, Tool>;

const ingestRepoTool = tool({
  description: 'Fetch and digest a public GitHub repository (README + source tree summary) into context. Use when the user shares a github.com repo URL and wants it understood or installed as a skill.',
  inputSchema: z.object({
    url: z.string().url().describe('The github.com repository URL.'),
    saveToDrive: z.boolean().default(false).describe('Persist the digest to the user\'s Drive storage.'),
  }),
  execute: async ({ url, saveToDrive }, options: { experimental_context?: { incognito?: boolean } }) => {
    try {
      const dest = await validateDestination(url);
      if (!dest.ok) return { ok: false, error: dest.reason };
      const incognito = options?.experimental_context?.incognito === true;
      const result = await ingestRepo(dest.url.toString(), { saveToDrive: saveToDrive && !incognito });
      return { ok: true, summary: result.summary, content: result.content.slice(0, 40000) };
    } catch (e) {
      return { ok: false, error: errMsg(e) };
    }
  },
});

/** name -> AI SDK tool object, grouped exactly like the agent tool groups. */
const TOOL_OBJECTS: Record<ToolGroup | 'selfmod' | 'webhook' | 'ingest', () => ToolSet> = {
  repo: () => ({
    getGitHubMe,
    listRepoFiles,
    readRepoFile,
    pushToGitHubRepo,
    createGitHubBranch,
    manageGitHubIssue,
    manageGitHubPullRequest,
  }),
  selfrepo: () => ({ listRepoFiles, readRepoFile }),
  web: () => ({ webSearch, readWebPage }),
  image: () => ({ generateImageTool }),
  study: () => ({ makeQuiz, makeFlashcards }),
  workspace: () => ({ saveMemoryFact, renderMultiFileWorkspace }),
  typescript: () => Object.fromEntries(typescriptToolDefs.map((t) => [t.name, tool({ description: t.description, inputSchema: t.inputSchema, execute: t.fn })])),
  code: () => Object.fromEntries(codeToolDefs.map((t) => [t.name, tool({ description: t.description, inputSchema: t.inputSchema, execute: t.fn })])),
  selfmod: () => ({ ...SELF_MOD_TOOLS }),
  webhook: () => ({ callWebhookConnector }),
  ingest: () => ({ ingestRepo: ingestRepoTool }),
};

/** Tools that change something outside this process: always gated behind user approval. */
export const WRITE_TOOLS = new Set([
  'pushToGitHubRepo',
  'createGitHubBranch',
  'manageGitHubIssue',
  'manageGitHubPullRequest',
  'generateImageTool',
  'callWebhookConnector',
  'codeExec',
  'triggerRedeploy',
]);

export interface ToolPlan {
  /** Resolved AI SDK tools keyed by tool name. */
  tools: ToolSet;
  activeNames: string[];
  /** Subset of activeNames that require explicit user approval before execution. */
  approvalNames: string[];
}

export interface BuildToolSetOpts {
  agentId: AgentId;
  permissions?: Record<string, Permission>;
  incognito?: boolean;
  wantMemoryTool?: boolean;
  webhookConfigured?: boolean;
}

/**
 * Builds the real AI SDK tool set for one agent turn, scoped by the agent's tool groups,
 * the user's connector permissions, and incognito mode. Consequential (write) tools are
 * returned in approvalNames so the agent can gate them behind explicit user approval.
 */
export function buildToolSet(opts: BuildToolSetOpts): ToolPlan {
  const def = getAgent(opts.agentId);
  const groups = def.tools ?? [];
  const permissions = opts.permissions ?? {};
  const tools: ToolSet = {};
  const approvalNames = new Set<string>();

  const add = (name: string, t: Tool, requiresApproval: boolean) => {
    tools[name] = t;
    if (requiresApproval) approvalNames.add(name);
  };

  const githubAllowed = (permissions['github'] ?? 'ask') !== 'blocked';
  const webAllowed = (permissions['web'] ?? 'ask') !== 'blocked';
  const webhookAllowed =
    opts.webhookConfigured === true &&
    (permissions['make'] ?? 'ask') !== 'blocked' &&
    (permissions['n8n'] ?? 'ask') !== 'blocked';

  for (const group of groups) {
    if (group === 'repo' && !githubAllowed) continue;
    if (group === 'web' && !webAllowed) continue;
    if (group === 'image' && (permissions['image_gen'] ?? 'ask') === 'blocked') continue;
    const maker = TOOL_OBJECTS[group as ToolGroup];
    if (!maker) continue;
    for (const [name, t] of Object.entries(maker())) {
      add(name, t, WRITE_TOOLS.has(name));
    }
  }

  if (opts.agentId === 'selfmod') {
    for (const [name, t] of Object.entries(TOOL_OBJECTS.selfmod())) {
      add(name, t, WRITE_TOOLS.has(name));
    }
  } else if (githubAllowed && (opts.agentId === 'coder' || opts.agentId === 'expert' || opts.agentId === 'leader')) {
    add('ingestRepo', TOOL_OBJECTS.ingest().ingestRepo, false);
  }

  if (webhookAllowed) {
    for (const [name, t] of Object.entries(TOOL_OBJECTS.webhook())) {
      add(name, t, true);
    }
  }

  if (opts.agentId === 'auto' && (opts.incognito || !opts.wantMemoryTool)) {
    delete tools['saveMemoryFact'];
  }
  approvalNames.delete('saveMemoryFact');

  if (opts.agentId === 'oneforall') {
    for (const name of Object.keys(tools)) approvalNames.add(name);
  }

  return { tools, activeNames: Object.keys(tools), approvalNames: [...approvalNames] };
}

/** Backwards-compatible helper used by tooling surfaces that only need names. */
export function buildToolsFor(opts: { agentId?: AgentId; toolGroups?: ToolGroup[]; askAll?: boolean }): { name: string }[] {
  if (opts.agentId) {
    const plan = buildToolSet({ agentId: opts.agentId });
    return plan.activeNames.map((name) => ({ name }));
  }
  return [];
}

export function listToolGroups(): ToolGroup[] {
  return ['repo', 'selfrepo', 'web', 'image', 'study', 'workspace', 'typescript', 'code'];
}
