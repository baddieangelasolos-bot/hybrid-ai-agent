import { tool } from 'ai';
import { z } from 'zod';
import { errMsg } from '../http';
import { redactSecrets, validatePushFiles, validatePath } from '../security';

export interface GhCfg {
  token: string;
  repo: string;
  branch: string;
}

export function ghConfig(): GhCfg {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || 'main';
  if (!token || !repo) throw new Error('GitHub is not configured: set GITHUB_TOKEN and GITHUB_REPO.');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('GITHUB_REPO must look like owner/name.');
  return { token, repo, branch };
}

/**
 * Enhanced GitHub tools mirroring the official MCP server capabilities.
 */
export function makeRepoTools(cfgOf: () => GhCfg) {
  const gh = async (path: string, init: { method?: string; body?: string; params?: Record<string, string>; accept?: string; raw?: boolean } = {}): Promise<unknown> => {
    const { token } = cfgOf();
    let url = 'https://api.github.com' + path;
    if (init.params) {
      const sp = new URLSearchParams(init.params);
      url += '?' + sp.toString();
    }
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      body: init.body,
      headers: {
        Accept: init.accept ?? 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error('GitHub ' + res.status + ': ' + redactSecrets(text).slice(0, 300));
    if (init.raw) return text;
    return text ? (JSON.parse(text) as unknown) : null;
  };

  // --- Context (Identity & Environment) ---

  const getGitHubMe = tool({
    description: 'Retrieves the profile details of the currently authenticated GitHub user.',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        const data = await gh('/user');
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const getGitHubTeams = tool({
    description: 'Lists the teams and organizations the authenticated user belongs to.',
    inputSchema: z.object({ user: z.string().optional() }),
    execute: async ({ user }) => {
      try {
        const data = await gh(user ? `/users/${encodeURIComponent(user)}/orgs` : '/user/orgs');
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const getGitHubTeamMembers = tool({
    description: 'Lists the members belonging to a specific organization team.',
    inputSchema: z.object({ org: z.string(), team_slug: z.string() }),
    execute: async ({ org, team_slug }) => {
      try {
        const data = await gh(`/orgs/${encodeURIComponent(org)}/teams/${encodeURIComponent(team_slug)}/members`);
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  // --- Repos (Files, Commits, Branches & Search) ---

  const listGitHubRepos = tool({
    description: 'Lists repositories accessible to the user token.',
    inputSchema: z.object({ type: z.enum(['all', 'owner', 'member']).optional() }),
    execute: async ({ type }) => {
      try {
        const params: Record<string, string> = {};
        if (type) params.type = type;
        const data = (await gh('/user/repos', { params })) as any[];
        return {
          ok: true,
          repos: data.map((r) => ({ name: r.full_name, private: r.private, url: r.html_url, description: r.description })),
        };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const listRepoFiles = tool({
    description: 'List file paths in the repository, optionally under a folder prefix.',
    inputSchema: z.object({ prefix: z.string().max(200).optional() }),
    execute: async ({ prefix }) => {
      try {
        const { repo, branch } = cfgOf();
        const data = (await gh('/repos/' + repo + '/git/trees/' + encodeURIComponent(branch) + '?recursive=1')) as {
          tree: { path: string; type: string }[];
          truncated?: boolean;
        };
        const p = prefix ?? '';
        const files = data.tree.filter((t) => t.type === 'blob' && t.path.startsWith(p)).map((t) => t.path);
        return { ok: true, count: files.length, files: files.slice(0, 400), truncated: files.length > 400 || data.truncated === true };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const readRepoFile = tool({
    description: 'Read one text file from the repository.',
    inputSchema: z.object({ path: z.string().min(1).max(200) }),
    execute: async ({ path }) => {
      try {
        const v = validatePath(path);
        if (!v.ok) return { ok: false, error: v.reason };
        const { repo, branch } = cfgOf();
        const data = (await gh('/repos/' + repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(branch))) as {
          content?: string;
          encoding?: string;
          size?: number;
          type?: string;
        };
        if (data.type !== 'file' || data.encoding !== 'base64' || typeof data.content !== 'string') {
          return { ok: false, error: 'Not a readable text file.' };
        }
        const text = Buffer.from(data.content, 'base64').toString('utf8');
        return { ok: true, path, size: data.size ?? text.length, content: text.slice(0, 60000) };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const gitCloneRepo = tool({
    description: 'Simulates cloning a public or accessible repository by listing its file structure. Returns the file list and root info.',
    inputSchema: z.object({
      owner: z.string().describe('Repository owner (e.g. facebook)'),
      repo: z.string().describe('Repository name (e.g. react)'),
      branch: z.string().optional().describe('Branch name (defaults to default branch)'),
    }),
    execute: async ({ owner, repo: repoName, branch }) => {
      try {
        // owner and repo come from the model: only plain GitHub names are allowed, so they cannot change the request path.
        if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repoName) || owner === '..' || repoName === '..') return { ok: false, error: 'owner and repo must be plain GitHub names like facebook and react.' };
        const repoPath = `${owner}/${repoName}`;
        const ref = branch || ((await gh(`/repos/${repoPath}`)) as any).default_branch;
        const data = (await gh(`/repos/${repoPath}/git/trees/${encodeURIComponent(ref)}?recursive=1`)) as {
          tree: { path: string; type: string }[];
          truncated?: boolean;
        };
        const files = data.tree.filter((t) => t.type === 'blob').map((t) => t.path);
        return {
          ok: true,
          repo: repoPath,
          branch: ref,
          count: files.length,
          files: files.slice(0, 500),
          truncated: files.length > 500 || data.truncated === true,
        };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  let lastPushAt = 0;
  const PUSH_COOLDOWN_MS = 3 * 60 * 1000;

  const pushToGitHubRepo = tool({
    description: 'Commit and push multiple file additions or updates to the repository in a single atomic commit.',
    inputSchema: z.object({
      message: z.string().min(3).max(200),
      files: z
        .array(
          z.object({
            path: z.string().min(1).max(200),
            action: z.enum(['write', 'delete']).default('write'),
            content: z.string().max(200000).optional(),
          }),
        )
        .min(1)
        .max(30),
    }),
    execute: async (input) => {
      try {
        if (Date.now() - lastPushAt < PUSH_COOLDOWN_MS) return { pushed: false, error: 'Rebuild-loop guard: a push happened less than 3 minutes ago. Wait for the Vercel build to finish (checkVercelDeployment) before pushing again.' };
        const verdict = validatePushFiles(input.files);
        if (!verdict.ok) return { pushed: false, error: verdict.reason };
        const { repo, branch } = cfgOf();
        const ref = (await gh('/repos/' + repo + '/git/ref/heads/' + encodeURIComponent(branch))) as { object: { sha: string } };
        const parent = (await gh('/repos/' + repo + '/git/commits/' + ref.object.sha)) as { tree: { sha: string } };
        const entries = input.files.map((f) =>
          f.action === 'delete'
            ? { path: f.path, mode: '100644', type: 'blob', sha: null }
            : { path: f.path, mode: '100644', type: 'blob', content: f.content ?? '' },
        );
        const tree = (await gh('/repos/' + repo + '/git/trees', {
          method: 'POST',
          body: JSON.stringify({ base_tree: parent.tree.sha, tree: entries }),
        })) as { sha: string };
        const commit = (await gh('/repos/' + repo + '/git/commits', {
          method: 'POST',
          body: JSON.stringify({ message: input.message, tree: tree.sha, parents: [ref.object.sha] }),
        })) as { sha: string; html_url?: string };
        await gh('/repos/' + repo + '/git/refs/heads/' + encodeURIComponent(branch), {
          method: 'PATCH',
          body: JSON.stringify({ sha: commit.sha }),
        });
        lastPushAt = Date.now();
        return { pushed: true, branch, commit: commit.sha, url: commit.html_url ?? '', files: input.files.length };
      } catch (e) {
        return { pushed: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const listGitHubBranches = tool({
    description: 'Lists all branches in the repository.',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        const { repo } = cfgOf();
        const data = await gh(`/repos/${repo}/branches`);
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const createGitHubBranch = tool({
    description: 'Creates a new branch from a source branch or commit SHA.',
    inputSchema: z.object({ branch: z.string(), from_sha: z.string() }),
    execute: async ({ branch, from_sha }) => {
      try {
        const { repo } = cfgOf();
        const data = await gh(`/repos/${repo}/git/refs`, {
          method: 'POST',
          body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: from_sha }),
        });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const listGitHubCommits = tool({
    description: 'Lists commit history for the repository.',
    inputSchema: z.object({ path: z.string().optional(), page: z.number().optional() }),
    execute: async ({ path, page }) => {
      try {
        const { repo } = cfgOf();
        const params: Record<string, string> = { page: String(page ?? 1) };
        if (path) params.path = path;
        const data = await gh(`/repos/${repo}/commits`, { params });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const getGitHubCommit = tool({
    description: 'Retrieves metadata and diff details for a specific commit SHA.',
    inputSchema: z.object({ sha: z.string() }),
    execute: async ({ sha }) => {
      try {
        const { repo } = cfgOf();
        const data = await gh(`/repos/${repo}/commits/${encodeURIComponent(sha)}`);
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const searchGitHubCode = tool({
    description: 'Searches code snippets across GitHub repositories.',
    inputSchema: z.object({ q: z.string() }),
    execute: async ({ q }) => {
      try {
        const data = await gh('/search/code', { params: { q } });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const searchGitHubRepositories = tool({
    description: 'Searches GitHub repositories using search qualifiers.',
    inputSchema: z.object({ q: z.string() }),
    execute: async ({ q }) => {
      try {
        const data = await gh('/search/repositories', { params: { q } });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  // --- Issues ---

  const manageGitHubIssue = tool({
    description: 'Consolidated tool to read, create, update, or comment on issues.',
    inputSchema: z.object({
      method: z.enum(['list', 'get', 'create', 'update', 'add_comment']),
      issue_number: z.number().optional(),
      title: z.string().optional(),
      body: z.string().optional(),
      state: z.enum(['open', 'closed']).optional(),
      labels: z.array(z.string()).optional(),
    }),
    execute: async (input) => {
      try {
        const { repo } = cfgOf();
        let path = `/repos/${repo}/issues`;
        let method = 'GET';
        let body: string | undefined;
        if (input.method !== 'list' && input.method !== 'create' && !Number.isInteger(input.issue_number)) return { ok: false, error: 'issue_number is required for ' + input.method + '.' };
        if (input.method === 'create' && !input.title) return { ok: false, error: 'title is required to create an issue.' };

        if (input.method === 'list') {
          // default
        } else if (input.method === 'get') {
          path += `/${input.issue_number}`;
        } else if (input.method === 'create') {
          method = 'POST';
          body = JSON.stringify({ title: input.title, body: input.body, labels: input.labels });
        } else if (input.method === 'update') {
          path += `/${input.issue_number}`;
          method = 'PATCH';
          body = JSON.stringify({ title: input.title, body: input.body, state: input.state, labels: input.labels });
        } else if (input.method === 'add_comment') {
          path += `/${input.issue_number}/comments`;
          method = 'POST';
          body = JSON.stringify({ body: input.body });
        }

        const data = await gh(path, { method, body });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  const searchGitHubIssues = tool({
    description: 'Searches issues and PRs across GitHub.',
    inputSchema: z.object({ q: z.string() }),
    execute: async ({ q }) => {
      try {
        const data = await gh('/search/issues', { params: { q } });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  // --- Pull Requests ---

  const manageGitHubPullRequest = tool({
    description: 'Consolidated tool to manage pull requests (list, get, create, merge, review).',
    inputSchema: z.object({
      method: z.enum(['list', 'get', 'create', 'merge', 'get_diff', 'get_files']),
      pull_number: z.number().optional(),
      title: z.string().optional(),
      body: z.string().optional(),
      head: z.string().optional(),
      base: z.string().optional(),
      commit_title: z.string().optional(),
    }),
    execute: async (input) => {
      try {
        const { repo } = cfgOf();
        let path = `/repos/${repo}/pulls`;
        let method = 'GET';
        let body: string | undefined;
        if (input.method !== 'list' && input.method !== 'create' && !Number.isInteger(input.pull_number)) return { ok: false, error: 'pull_number is required for ' + input.method + '.' };
        if (input.method === 'create' && (!input.title || !input.head || !input.base)) return { ok: false, error: 'title, head and base are required to create a pull request.' };

        if (input.method === 'list') {
          // default
        } else if (input.method === 'get') {
          path += `/${input.pull_number}`;
        } else if (input.method === 'create') {
          method = 'POST';
          body = JSON.stringify({ title: input.title, body: input.body, head: input.head, base: input.base });
        } else if (input.method === 'merge') {
          path += `/${input.pull_number}/merge`;
          method = 'PUT';
          body = JSON.stringify({ commit_title: input.commit_title });
        } else if (input.method === 'get_files') {
          path += `/${input.pull_number}/files`;
        } else if (input.method === 'get_diff') {
          path += `/${input.pull_number}`;
          const diff = (await gh(path, { accept: 'application/vnd.github.diff', raw: true })) as string;
          return { ok: true, diff: diff.slice(0, 60000), truncated: diff.length > 60000 };
        }

        const data = await gh(path, { method, body });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  // --- Users ---

  const searchGitHubUsers = tool({
    description: 'Search for GitHub users by username or email.',
    inputSchema: z.object({ q: z.string() }),
    execute: async ({ q }) => {
      try {
        const data = await gh('/search/users', { params: { q } });
        return { ok: true, data };
      } catch (e) {
        return { ok: false, error: redactSecrets(errMsg(e)) };
      }
    },
  });

  return {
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
