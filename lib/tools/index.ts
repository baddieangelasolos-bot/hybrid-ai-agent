import type { Tool } from 'ai';
import type { ToolGroup } from '../agents';
import { CONNECTORS, type ToolRisk } from '../connectors/registry';
import type { Permission } from '../types';
import { renderMultiFileWorkspace, saveMemoryFact } from './core';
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
}

/**
 * Builds only the tools one agent needs. Small toolsets keep prompts short, which matters on
 * free tiers with tight per-minute token limits.
 */
export function buildToolsFor(groups: ToolGroup[], permissions: Record<string, Permission>, opts: { memory: boolean }): Toolset {
  const tools: Record<string, Tool> = {};
  const toolApproval: Toolset['toolApproval'] = {};

  if (opts.memory) tools.saveMemoryFact = saveMemoryFact as unknown as Tool;
  if (groups.includes('workspace')) tools.renderMultiFileWorkspace = renderMultiFileWorkspace as unknown as Tool;
  if (groups.includes('image')) tools.generateImage = generateImageTool as unknown as Tool;
  if (groups.includes('study')) {
    tools.makeQuiz = makeQuiz as unknown as Tool;
    tools.makeFlashcards = makeFlashcards as unknown as Tool;
  }

  const wanted = new Set<string>();
  if (groups.includes('repo')) for (const id of ['github', 'vercel']) wanted.add(id);
  if (groups.includes('web')) wanted.add('web');

  for (const c of CONNECTORS) {
    if (c.status !== 'active' || !wanted.has(c.id)) continue;
    const permission = permissions[c.id] ?? c.defaultPermission;
    if (permission === 'blocked') continue;
    for (const t of c.tools) {
      const impl = IMPLEMENTATIONS[t.name];
      if (!impl || t.name === 'callWebhookConnector') continue;
      tools[t.name] = impl;
      const rule = approvalFor(t.name, t.risk, permission);
      if (t.name === 'manageGitHubPullRequest') {
        // Merging is as impactful as a push, so it asks every time, even when the connector is set to "always allow".
        toolApproval[t.name] = (input) => (input?.method === 'merge' ? { type: 'user-approval', reason: MERGE_REASON } : rule);
      } else if (rule) toolApproval[t.name] = () => rule;
    }
  }

  if (groups.includes('selfrepo') && (permissions.selfmod ?? 'ask') !== 'blocked') {
    // The Self-Modifier's own connection: separate tokens, pinned to this app's repository and Vercel project.
    Object.assign(tools, SELF_MOD_TOOLS);
    const repo = pinnedRepo().repo ?? 'this app\'s repository';
    toolApproval.pushToGitHubRepo = () => ({ type: 'user-approval', reason: 'The Self-Modifier wants to commit to YOUR APP\'S OWN repository (' + repo + '). Vercel will deploy it automatically.' });
    toolApproval.triggerRedeploy = () => ({ type: 'user-approval', reason: 'The Self-Modifier wants to redeploy this app\'s own Vercel project.' });
  }

  if (groups.includes('repo')) {
    const webhookIds = ['make', 'n8n', ...Object.keys(permissions).filter((k) => k.startsWith('custom:'))];
    if (webhookIds.some((id) => (permissions[id] ?? 'ask') !== 'blocked')) {
      tools.callWebhookConnector = IMPLEMENTATIONS.callWebhookConnector;
      toolApproval.callWebhookConnector = (input) => {
        const id = typeof input.connectorId === 'string' ? input.connectorId : '';
        const permission = permissions[id] ?? 'blocked';
        if (permission === 'blocked') return { type: 'user-approval', reason: 'Connector is blocked; denying is recommended.' };
        return approvalFor('callWebhookConnector', 'write', permission);
      };
    }
  }

  return { tools, toolApproval, activeNames: Object.keys(tools) };
}
