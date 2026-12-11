import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';

export function makePullRequestTools(gh: GhClient, cfgOf: () => GhCfg) {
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
        return handleGhError(e);
      }
    },
  });

  return { manageGitHubPullRequest };
}