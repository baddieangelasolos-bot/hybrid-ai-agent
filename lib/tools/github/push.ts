import { tool } from 'ai';
import { z } from 'zod';
import { GhClient, handleGhError } from './client';
import { GhCfg } from './config';
import { validatePushFiles } from '../../security';

let lastPushAt = 0;
const PUSH_COOLDOWN_MS = 3 * 60 * 1000;

export function makePushTools(gh: GhClient, cfgOf: () => GhCfg) {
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
        if (Date.now() - lastPushAt < PUSH_COOLDOWN_MS) {
          return { pushed: false, error: 'Rebuild-loop guard: a push happened less than 3 minutes ago. Wait for the Vercel build to finish (checkVercelDeployment) before pushing again.' };
        }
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
        return handleGhError(e);
      }
    },
  });

  return { pushToGitHubRepo };
}