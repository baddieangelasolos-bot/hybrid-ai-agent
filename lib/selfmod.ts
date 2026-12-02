import type { VercelCfg } from './vercel';

/**
 * The Self-Modifier connection. It is deliberately separate from the normal GitHub and Vercel connectors:
 *  - it only ever reads SELFMOD_* variables (never GITHUB_TOKEN or VERCEL_TOKEN);
 *  - the repository is pinned to this app's own repository (taken from Vercel's own system variables);
 *  - the Vercel project is pinned to the project this code is running in (VERCEL_PROJECT_ID).
 */

const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Hard‑coded branch the Self‑Modifier may ever touch. */
export const SELF_MODIFIER_BRANCH = 'EDITH-self-modifyer-agent';

export type RepoSource = 'vercel-git' | 'SELFMOD_GITHUB_REPO' | null;

export interface PinnedRepo {
  repo: string | null;
  source: RepoSource;
  /** Set when SELFMOD_GITHUB_REPO points somewhere else than this app's repository (it is ignored). */
  conflict: string | null;
}

export function pinnedRepo(): PinnedRepo {
  const owner = process.env.VERCEL_GIT_REPO_OWNER?.trim();
  const slug = process.env.VERCEL_GIT_REPO_SLUG?.trim();
  const own = owner && slug ? owner + '/' + slug : null;
  const typed = process.env.SELFMOD_GITHUB_REPO?.trim() || null;
  if (own) {
    const conflict = typed && typed.toLowerCase() !== own.toLowerCase() ? typed : null;
    return { repo: own, source: 'vercel-git', conflict };
  }
  if (typed && REPO_RE.test(typed)) return { repo: typed, source: 'SELFMOD_GITHUB_REPO', conflict: null };
  return { repo: null, source: null, conflict: null };
}

export interface SelfModGithubCfg {
  token: string;
  repo: string;
  branch: string;
}

export function selfModGithubConfig(): SelfModGithubCfg {
  const token = process.env.SELFMOD_GITHUB_TOKEN?.trim();
  if (!token) throw new Error('The Self-Modifier is not connected: add its own GitHub token in Settings > Self-Modifier connection.');
  const { repo } = pinnedRepo();
  if (!repo) throw new Error('The Self-Modifier does not know which repository is this app. Enter it (owner/name) in Settings > Self-Modifier connection.');
  return { token, repo, branch: SELF_MODIFIER_BRANCH };
}

export function selfModVercelConfig(): VercelCfg {
  const token = process.env.SELFMOD_VERCEL_TOKEN?.trim();
  if (!token) throw new Error('The Self-Modifier is not connected to Vercel: add its own Vercel token in Settings > Self-Modifier connection.');
  const projectId = process.env.VERCEL_PROJECT_ID?.trim();
  if (!projectId) throw new Error('This deployment does not expose VERCEL_PROJECT_ID, so the Self-Modifier cannot pin the Vercel project.');
  const teamId = process.env.SELFMOD_VERCEL_TEAM_ID?.trim() || process.env.VERCEL_TEAM_ID?.trim() || undefined;
  return { token, projectId, teamId };
}

export interface SelfModStatus {
  githubTokenSet: boolean;
  vercelTokenSet: boolean;
  repo: string | null;
  repoSource: RepoSource;
  repoConflict: string | null;
  branch: string;
  projectId: string | null;
  teamId: string | null;
  ready: boolean;
  missing: string[];
}

export function selfModStatus(): SelfModStatus {
  const githubTokenSet = Boolean(process.env.SELFMOD_GITHUB_TOKEN?.trim());
  const vercelTokenSet = Boolean(process.env.SELFMOD_VERCEL_TOKEN?.trim());
  const pin = pinnedRepo();
  const projectId = process.env.VERCEL_PROJECT_ID?.trim() || null;
  const teamId = process.env.SELFMOD_VERCEL_TEAM_ID?.trim() || process.env.VERCEL_TEAM_ID?.trim() || null;
  const missing: string[] = [];
  if (!githubTokenSet) missing.push('SELFMOD_GITHUB_TOKEN');
  if (!vercelTokenSet) missing.push('SELFMOD_VERCEL_TOKEN');
  if (!pin.repo) missing.push('SELFMOD_GITHUB_REPO');
  if (!projectId) missing.push('VERCEL_PROJECT_ID');
  return { githubTokenSet, vercelTokenSet, repo: pin.repo, repoSource: pin.source, repoConflict: pin.conflict, branch: SELF_MODIFIER_BRANCH, projectId, teamId, ready: missing.length === 0, missing };
}

/** What the Self-Modifier is told about its own connection each turn. */
export function selfModLines(): string[] {
  const st = selfModStatus();
  if (st.ready) {
    return ['Self-Modifier connection: CONNECTED. Pinned to GitHub repository ' + st.repo + ' (branch ' + st.branch + ') and to this app\'s own Vercel project. It cannot touch any other repository or project. Tools: listRepoFiles, readRepoFile, pushToGitHubRepo (asks the user to approve), checkVercelDeployment, triggerRedeploy (asks the user to approve).'];
  }
  return ['Self-Modifier connection: NOT connected yet (missing ' + st.missing.join(', ') + '). Tell the user to open Settings > Self-Modifier connection and add its own GitHub and Vercel tokens. Until then you can only explain and draft changes.'];
}
