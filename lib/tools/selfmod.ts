import type { Tool } from 'ai';
import { selfModGithubConfig, selfModVercelConfig } from '../selfmod';
import { makeRepoTools } from './github';
import { makeVercelTools } from './vercel';

/**
 * Same tool names as the normal GitHub and Vercel tools, but bound to the Self-Modifier's own pinned connection.
 * PINNING RULE: exactly these five tools and nothing else. Do not add tools that can reach other repositories
 * (for example listGitHubRepos or the search tools); the unit test fails if the list changes.
 */
const repo = makeRepoTools(selfModGithubConfig);
const vercel = makeVercelTools(selfModVercelConfig);

export const SELF_MOD_TOOLS: Record<string, Tool> = {
  listRepoFiles: repo.listRepoFiles,
  readRepoFile: repo.readRepoFile,
  pushToGitHubRepo: repo.pushToGitHubRepo,
  checkVercelDeployment: vercel.checkVercelDeployment,
  triggerRedeploy: vercel.triggerRedeploy,
} as unknown as Record<string, Tool>;
