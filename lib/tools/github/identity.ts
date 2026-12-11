import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';

export function makeIdentityTools(gh: GhClient, cfgOf: () => GhCfg) {
  const getGitHubMe = tool({
    description: 'Retrieves the profile details of the currently authenticated GitHub user.',
    inputSchema: z.object({}),
    execute: async () => {
      try {
        const data = await gh('/user');
        return { ok: true, data };
      } catch (e) {
        return handleGhError(e);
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
        return handleGhError(e);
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
        return handleGhError(e);
      }
    },
  });

  return { getGitHubMe, getGitHubTeams, getGitHubTeamMembers };
}