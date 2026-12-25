// Edith Code terminal endpoint. Its own token (EDITH_CLI_TOKEN), not the app login.
import { AGENTS, effectiveEffort } from '@/lib/agents';
import { handleCli } from '@/lib/cli/server';
import { createFailoverModel, getChain } from '@/lib/failover';
import { estimateTokens } from '@/lib/history';
import { loadRunnerConfig } from '@/lib/tasks/pairing';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  return handleCli(req, (await loadRunnerConfig()).cliToken, (chars) => {
    const { nodes } = getChain({ agent: 'coder', tools: true, estTokens: estimateTokens(chars) });
    return nodes.length ? createFailoverModel(nodes, { effort: effectiveEffort('coder', null), ttftMs: AGENTS.coder.ttftMs }) : null;
  });
}
