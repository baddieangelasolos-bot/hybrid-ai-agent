import type { Tool } from 'ai';
import { selfModGithubConfig, selfModVercelConfig } from '../selfmod';
import { makeRepoTools } from './github';
import { makeVercelTools } from './vercel';

/** Same tool names as the normal GitHub and Vercel tools, but bound to the Self-Modifier's own pinned connection. */
const repo = makeRepoTools(selfModGithubConfig);
const vercel = makeVercelTools(selfModVercelConfig);

export const SELF_MOD_TOOLS: Record<string, Tool> = {
  listGitHubRepos: repo.listGitHubRepos,
  listRepoFiles: repo.listRepoFiles,
  readRepoFile: repo.readRepoFile,
  pushToGitHubRepo: repo.pushToGitHubRepo,
  checkVercelDeployment: vercel.checkVercelDeployment,
  triggerRedeploy: vercel.triggerRedeploy,
} as unknown as Record<string, Tool>;
