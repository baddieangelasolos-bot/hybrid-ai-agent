import { CoreTool } from 'ai';
import * as core from './core';
import * as web from './web';
import * as github from './github';
import * as vercel from './vercel';
import * as webhook from './webhook';
import * as image from './image';
import * as study from './study';
import * as selfmod from './selfmod';

export const IMPLEMENTATIONS: Record<string, CoreTool<any, any>> = {
  // Core
  saveMemoryFact: core.saveMemoryFact,

  // Web
  webSearch: web.webSearch,
  readWebPage: web.readWebPage,

  // GitHub
  getGitHubMe: github.getGitHubMe,
  getGitHubTeams: github.getGitHubTeams,
  getGitHubTeamMembers: github.getGitHubTeamMembers,
  listGitHubRepos: github.listGitHubRepos,
  listRepoFiles: github.listRepoFiles,
  readRepoFile: github.readRepoFile,
  pushToGitHubRepo: github.pushToGitHubRepo,
  listGitHubBranches: github.listGitHubBranches,
  createGitHubBranch: github.createGitHubBranch,
  listGitHubCommits: github.listGitHubCommits,
  getGitHubCommit: github.getGitHubCommit,
  searchGitHubCode: github.searchGitHubCode,
  searchGitHubRepositories: github.searchGitHubRepositories,
  manageGitHubIssue: github.manageGitHubIssue,
  searchGitHubIssues: github.searchGitHubIssues,
  manageGitHubPullRequest: github.manageGitHubPullRequest,
  searchGitHubUsers: github.searchGitHubUsers,

  // Vercel
  checkVercelDeployment: vercel.checkVercelDeployment,
  triggerRedeploy: vercel.triggerRedeploy,

  // Webhooks
  callWebhookConnector: webhook.callWebhookConnector,

  // Image
  generateImage: image.generateImage,

  // Study
  studyMaterial: study.studyMaterial,

  // Self-Modifier
  ...selfmod.SELF_MOD_TOOLS,
};

export const APPROVAL_REASONS: Record<string, string> = {
  pushToGitHubRepo: 'Commit code changes to the repository.',
  triggerRedeploy: 'Redeploy the application to Vercel.',
  callWebhookConnector: 'Trigger an external automation workflow.',
  manageGitHubIssue: 'Create, update, or comment on an issue on GitHub.',
  manageGitHubPullRequest: 'Manage pull requests and reviews on GitHub.',
  createGitHubBranch: 'Create a new branch on GitHub.',
};
