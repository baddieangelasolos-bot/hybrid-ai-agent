import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';

export function makeIssuesTools(gh: GhClient, cfgOf: () => GhCfg) {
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
        return handleGhError(e);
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
        return handleGhError(e);
      }
    },
  });

  return { manageGitHubIssue, searchGitHubIssues };
}