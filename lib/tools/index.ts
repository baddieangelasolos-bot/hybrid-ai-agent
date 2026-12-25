import type { Tool, UIMessage } from 'ai';
import type { ToolGroup } from '../agents';
import { connectorAllowed, DEFAULT_CONTROLS, type ConnectorControls } from '../connectors/modes';
import { strictest } from '../connectors/permissions';
import { CONNECTORS, type ToolRisk } from '../connectors/registry';
import type { McpEntry } from '../mcp';
import type { Permission } from '../types';
import { makeBoardTools } from './board';
import { renderMultiFileWorkspace, saveMemoryFact } from './core';
import { makeFileTools } from './files';
import { makePhoneTools } from './phone';
import { makeUtilityTools } from './utility';
import {
  createGitHubBranch,
  getGitHubCommit,
  getGitHubMe,
  getGitHubTeamMembers,
  getGitHubTeams,
  listGitHubBranches,
  listGitHubCommits,
  listGitHubRepos,
  listRepoFiles,
  readRepoFile,
  gitCloneRepo,
  manageGitHubIssue,
  manageGitHubPullRequest,
  pushToGitHubRepo,
  searchGitHubCode,
  searchGitHubIssues,
  searchGitHubRepositories,
  searchGitHubUsers,
} from './github';
import { pinnedRepo } from '../selfmod';
import { SELF_MOD_TOOLS } from './selfmod';
import { generateImageTool } from './image';
import { findSkillsTool } from './skills';
import { makeFlashcards, makeQuiz } from './study';
import { checkVercelDeployment, triggerRedeploy } from './vercel';
import { callWebhookConnector } from './webhook';
import { readWebPage, webSearch } from './web';

const IMPLEMENTATIONS: Record<string, Tool> = {
  getGitHubMe,
  getGitHubTeams,
  getGitHubTeamMembers,
  listGitHubRepos,
  listRepoFiles,
  readRepoFile,
  gitCloneRepo,
  pushToGitHubRepo,
  listGitHubBranches,
  createGitHubBranch,
  listGitHubCommits,
  getGitHubCommit,
  searchGitHubCode,
  searchGitHubRepositories,
  manageGitHubIssue,
  searchGitHubIssues,
  manageGitHubPullRequest,
  searchGitHubUsers,
  checkVercelDeployment,
  triggerRedeploy,
  webSearch,
  readWebPage,
  callWebhookConnector,
} as unknown as Record<string, Tool>;

type Approval = 'user-approval' | { type: 'user-approval'; reason: string } | undefined;

const REASONS: Record<string, string> = {
  pushToGitHubRepo: 'The agent wants to commit files to your GitHub repository.',
  triggerRedeploy: 'The agent wants to redeploy this Vercel project.',
  callWebhookConnector: 'The agent wants to call an external automation webhook.',
  createGitHubBranch: 'The agent wants to create a new branch in your GitHub repository.',
  manageGitHubIssue: 'The agent wants to create, change or comment on a GitHub issue.',
  manageGitHubPullRequest: 'The agent wants to create or change a GitHub pull request.',
};

const MERGE_REASON = 'The agent wants to MERGE a pull request. A merge changes the branch Vercel deploys, so it always needs your approval.';

function approvalFor(tool: string, risk: ToolRisk, permission: Permission): Approval {
  if (risk === 'critical') return { type: 'user-approval', reason: REASONS[tool] ?? 'High-impact action.' };
  if (permission === 'ask') return { type: 'user-approval', reason: REASONS[tool] ?? 'This connector is set to ask first.' };
  if (risk === 'write' && permission !== 'always') return { type: 'user-approval', reason: REASONS[tool] ?? 'Write action.' };
  return undefined;
}

export interface Toolset {
  tools: Record<string, Tool>;
  toolApproval: Record<string, (input: Record<string, unknown>) => Approval>;
  activeNames: string[];
  /** Connections whose tools are in this toolset (for the prompt: what EDITH may use on its own). */
  connectors: { id: string; name: string; tools: string[] }[];
}

/**
 * Builds only the tools one agent needs. Small toolsets keep prompts short, which matters on
 * free tiers with tight per-minute token limits.
 */
export function buildToolsFor(groups: ToolGroup[], permissions: Record<string, Permission>, opts: { controls?: ConnectorControls; mentions?: string[]; memory: boolean; whiteboard?: string; tz?: string; messages?: UIMessage[]; mcp?: McpEntry[]; phone?: string }): Toolset {
  const tools: Record<string, Tool> = {};
  const toolApproval: Toolset['toolApproval'] = {};
  const controls = opts.controls ?? DEFAULT_CONTROLS;
  const mentioned = new Set(opts.mentions ?? []);
  const connectors: Toolset['connectors'] = [];

  if (opts.memory) tools.saveMemoryFact = saveMemoryFact as unknown as Tool;
  if (groups.includes('workspace')) tools.renderMultiFileWorkspace = renderMultiFileWorkspace as unknown as Tool;
  if (groups.includes('image')) tools.generateImage = generateImageTool as unknown as Tool;
  // Read-only lookup of file-based skills (skills/*.md); loads only the 1-2 that match the task.
  tools.findSkills = findSkillsTool as unknown as Tool;
  if (groups.includes('study')) {
    tools.makeQuiz = makeQuiz as unknown as Tool;
    tools.makeFlashcards = makeFlashcards as unknown as Tool;
  }

  // Built-in tools: they only touch this chat, the user's whiteboard or the screen, so they never need approval.
  if (groups.includes('utility')) Object.assign(tools, makeUtilityTools(opts.tz) as unknown as Record<string, Tool>);
  if (groups.includes('files')) Object.assign(tools, makeFileTools(opts.messages ?? []) as unknown as Record<string, Tool>);
  // only when the phone is paired; filing a request is harmless, running needs the owner's tap on the card
  if (groups.includes('phone') && opts.phone) Object.assign(tools, makePhoneTools(opts.phone) as unknown as Record<string, Tool>);
  if (groups.includes('board')) Object.assign(tools, makeBoardTools(opts.whiteboard ?? '') as unknown as Record<string, Tool>);

  const wanted = new Set<string>();
  if (groups.includes('repo')) for (const id of ['github', 'vercel']) wanted.add(id);
  if (groups.includes('web')) wanted.add('web');
  // An @ mention brings that connection in even when this agent would not normally hold it (still subject to the modes, the switches and the permissions below).
  for (const id of ['github', 'vercel', 'web']) if (mentioned.has(id)) wanted.add(id);

  for (const c of CONNECTORS) {
    if (c.status !== 'active' || !wanted.has(c.id) || !connectorAllowed(c.id, controls)) continue;
    const permission = permissions[c.id] ?? c.defaultPermission;
    if (permission === 'blocked') continue;
    for (const t of c.tools) {
      const impl = IMPLEMENTATIONS[t.name];
      if (!impl || t.name === 'callWebhookConnector') continue;
      // A single tool can be blocked or made stricter than its connector (never looser; the server enforces that when it reads the settings).
      const toolPermission = permissions[c.id + '/' + t.name] ?? permission;
      if (toolPermission === 'blocked') continue;
      tools[t.name] = impl;
      const entry = connectors.find((x) => x.id === c.id) ?? (connectors.push({ id: c.id, name: c.name, tools: [] }), connectors[connectors.length - 1]);
      entry.tools.push(t.name);
      const rule = approvalFor(t.name, t.risk, toolPermission);
      if (t.name === 'manageGitHubPullRequest') {
        // Merging is as impactful as a push, so it asks every time, even when the connector is set to "always allow".
        toolApproval[t.name] = (input) => (input?.method === 'merge' ? { type: 'user-approval', reason: MERGE_REASON } : rule);
      } else if (rule) toolApproval[t.name] = () => rule;
    }
  }

  // The user's own MCP servers. Unknown servers default to "ask"; each tool can be blocked or set to always allow.
  for (const e of groups.includes('mcp') ? (opts.mcp ?? []) : []) {
    if (!connectorAllowed('mcp:' + e.serverId, controls)) continue;
    const serverPermission = permissions['mcp:' + e.serverId] ?? 'ask';
    const chosen = permissions['mcp:' + e.serverId + '/' + e.toolName] ?? serverPermission;
    if (serverPermission === 'blocked' || chosen === 'blocked') continue;
    // Tools the server does not mark read-only are writes: they ask every time, even when allowed.
    const toolPermission = e.risk === 'write' ? strictest(chosen, 'ask') : chosen;
    tools[e.key] = e.tool;
    const rule = approvalFor(e.key, e.risk, toolPermission);
    if (rule) {
      const reason = 'The agent wants to run "' + e.toolName + '" on your MCP server "' + e.serverId + '".';
      toolApproval[e.key] = () => ({ type: 'user-approval', reason });
    }
  }

  if (groups.includes('selfrepo') && (permissions.selfmod ?? 'ask') !== 'blocked') {
    // The Self-Modifier's own connection: separate tokens, pinned to this app's repository and Vercel project.
    Object.assign(tools, SELF_MOD_TOOLS);
    const repo = pinnedRepo().repo ?? 'this app\'s repository';
    toolApproval.pushToGitHubRepo = () => ({ type: 'user-approval', reason: 'The Self-Modifier wants to commit to YOUR APP\'S OWN repository (' + repo + '). Vercel will deploy it automatically.' });
    toolApproval.triggerRedeploy = () => ({ type: 'user-approval', reason: 'The Self-Modifier wants to redeploy this app\'s own Vercel project.' });
  }

  {
    const webhookIds = ['make', 'n8n', 'zapier', ...Object.keys(permissions).filter((k) => k.startsWith('custom:'))];
    const usable = webhookIds.filter((id) => (permissions[id] ?? 'ask') !== 'blocked' && connectorAllowed(id, controls));
    if (usable.length > 0 && (groups.includes('repo') || webhookIds.some((id) => mentioned.has(id)))) {
      // The tool itself refuses connections that are switched off, in case the model names one anyway.
      const base = IMPLEMENTATIONS.callWebhookConnector as unknown as { execute: (i: { connectorId?: string }, o: unknown) => unknown };
      tools.callWebhookConnector = {
        ...IMPLEMENTATIONS.callWebhookConnector,
        execute: (input: { connectorId?: string }, o: unknown) => (usable.includes(String(input?.connectorId)) ? base.execute(input, o) : { ok: false, error: 'That connection is switched off or blocked.' }),
      } as unknown as Tool;
      for (const id of usable) connectors.push({ id, name: CONNECTORS.find((c) => c.id === id)?.name ?? id, tools: ['callWebhookConnector'] });
      toolApproval.callWebhookConnector = (input) => {
        const id = typeof input.connectorId === 'string' ? input.connectorId : '';
        const permission = permissions[id] ?? 'blocked';
        if (permission === 'blocked') return { type: 'user-approval', reason: 'Connector is blocked; denying is recommended.' };
        return approvalFor('callWebhookConnector', 'write', permission);
      };
    }
  }

  return { tools, toolApproval, activeNames: Object.keys(tools), connectors };
}
