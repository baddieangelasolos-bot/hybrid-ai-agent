import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';
import { validatePath } from '../../security';

export function makeRepoTools(gh: GhClient, cfgOf: () => GhCfg) {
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
      }
    },
  });

  return {
    listGitHubRepos,
    listRepoFiles,
    readRepoFile,
    gitCloneRepo,
    listGitHubBranches,
    createGitHubBranch,
    listGitHubCommits,
    getGitHubCommit,
    searchGitHubCode,
    searchGitHubRepositories,
  };
}