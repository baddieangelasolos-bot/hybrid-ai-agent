import { safeFetch, redactSecrets } from './security';

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export function getGitHubConfig(): GitHubConfig | null {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || 'main';
  if (!token || !repo) return null;
  const [owner, repoName] = repo.split('/');
  if (!owner || !repoName) return null;
  return { token, owner, repo: repoName, branch };
}

async function ghRequest(
  config: GitHubConfig,
  path: string,
  options: { method?: string; body?: unknown; accept?: string } = {}
): Promise<unknown> {
  const url = `https://api.github.com${path}`;
  const response = await safeFetch(url, {
    method: options.method ?? 'GET',
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers: {
      Accept: options.accept ?? 'application/vnd.github+json',
      Authorization: `Bearer ${config.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    allowedHosts: ['api.github.com'],
    timeout: 30000,
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`GitHub ${response.status}: ${redactSecrets(text).slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

export async function createBranch(
  owner: string,
  repo: string,
  branchName: string,
  baseBranch: string
): Promise<void> {
  const config = getGitHubConfig();
  if (!config) throw new Error('GitHub not configured: set GITHUB_TOKEN and GITHUB_REPO');
  if (config.owner !== owner || config.repo !== repo) {
    throw new Error('Repository mismatch');
  }

  const baseRef = await ghRequest(config, `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`) as { object: { sha: string } };
  const baseSha = baseRef.object.sha;

  await ghRequest(config, `/repos/${owner}/${repo}/git/refs`, {
    method: 'POST',
    body: { ref: `refs/heads/${branchName}`, sha: baseSha },
  });
}

export async function mergeBranch(
  owner: string,
  repo: string,
  branchName: string,
  baseBranch: string,
  title: string,
  body: string
): Promise<{ merged: boolean; prUrl?: string }> {
  const config = getGitHubConfig();
  if (!config) throw new Error('GitHub not configured: set GITHUB_TOKEN and GITHUB_REPO');
  if (config.owner !== owner || config.repo !== repo) {
    throw new Error('Repository mismatch');
  }

  const pr = await ghRequest(config, `/repos/${owner}/${repo}/pulls`, {
    method: 'POST',
    body: { title, body, head: branchName, base: baseBranch },
  }) as { number: number; html_url: string };

  const mergeResult = await ghRequest(config, `/repos/${owner}/${repo}/pulls/${pr.number}/merge`, {
    method: 'PUT',
    body: { commit_title: title },
  }) as { merged: boolean; sha?: string };

  return { merged: mergeResult.merged, prUrl: pr.html_url };
}

export function generateBranchName(sessionId: string, title?: string): string {
  const shortId = sessionId.slice(0, 8);
  if (title) {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 30);
    return `edith-code/${slug}/${shortId}`;
  }
  return `edith-code/${shortId}`;
}
