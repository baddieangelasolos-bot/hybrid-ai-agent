import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';

export function makeUsersTools(gh: GhClient, cfgOf: () => GhCfg) {
  const searchGitHubUsers = tool({
    description: 'Search for GitHub users by username or email.',
    inputSchema: z.object({ q: z.string() }),
    execute: async ({ q }) => {
      try {
        const data = await gh('/search/users', { params: { q } });
        return { ok: true, data };
      } catch (e) {
        return handleGhError(e);
      }
    },
  });

  return { searchGitHubUsers };
}