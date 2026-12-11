import { GhCfg, ghConfig, createGhClient } from './config';
import { makeIdentityTools } from './identity';
import { makeRepoTools as makeRepoToolsInternal } from './repos';
import { makePushTools } from './push';
import { makeIssuesTools } from './issues';
import { makePullRequestTools } from './pull-requests';
import { makeUsersTools } from './users';
import type { GhClient } from './client';

export type { GhCfg };
export { ghConfig };

export function makeRepoTools(cfgOf: () => GhCfg) {
  const gh = createGhClient(cfgOf);
  
  const identity = makeIdentityTools(gh, cfgOf);
  const repos = makeRepoToolsInternal(gh, cfgOf);
  const push = makePushTools(gh, cfgOf);
  const issues = makeIssuesTools(gh, cfgOf);
  const pullRequests = makePullRequestTools(gh, cfgOf);
  const users = makeUsersTools(gh, cfgOf);

  return {
    ...identity,
    ...repos,
    ...push,
    ...issues,
    ...pullRequests,
    ...users,
  };
}

const generic = makeRepoTools(ghConfig);

export const getGitHubMe = generic.getGitHubMe;
export const getGitHubTeams = generic.getGitHubTeams;
export const getGitHubTeamMembers = generic.getGitHubTeamMembers;
export const listGitHubRepos = generic.listGitHubRepos;
export const listRepoFiles = generic.listRepoFiles;
export const readRepoFile = generic.readRepoFile;
export const gitCloneRepo = generic.gitCloneRepo;
export const pushToGitHubRepo = generic.pushToGitHubRepo;
export const listGitHubBranches = generic.listGitHubBranches;
export const createGitHubBranch = generic.createGitHubBranch;
export const listGitHubCommits = generic.listGitHubCommits;
export const getGitHubCommit = generic.getGitHubCommit;
export const searchGitHubCode = generic.searchGitHubCode;
export const searchGitHubRepositories = generic.searchGitHubRepositories;
export const manageGitHubIssue = generic.manageGitHubIssue;
export const searchGitHubIssues = generic.searchGitHubIssues;
export const manageGitHubPullRequest = generic.manageGitHubPullRequest;
export const searchGitHubUsers = generic.searchGitHubUsers;