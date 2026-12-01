import { z } from 'zod';
import { getAgent, listAgents, AgentId, ToolGroup } from '../agents';
import { repoToolDefs, selfRepoToolDefs } from './github';
import { webToolDefs } from './web';
import { imageToolDefs } from './image';
import { studyToolDefs } from './study';
import { workspaceToolDefs } from './workspace';
import { typescriptToolDefs } from './typescript';
import { codeToolDefs } from './code';

const TOOL_GROUP_MAP: Record<ToolGroup, () => ToolDef[]> = {
  repo: () => repoToolDefs,
  selfrepo: () => selfRepoToolDefs,
  web: () => webToolDefs,
  image: () => imageToolDefs,
  study: () => studyToolDefs,
  workspace: () => workspaceToolDefs,
  typescript: () => typescriptToolDefs,
  code: () => codeToolDefs,
};

interface BuildToolsOpts {
  agentId?: AgentId;
  toolGroups?: ToolGroup[];
  /** When true, every tool requires explicit user approval before execution. */
  askAll?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  fn: (args: any) => Promise<any>;
  risk: 'read' | 'write';
  requiresApproval?: boolean;
}

function buildGroupDefs(groups: ToolGroup[], askAll: boolean): ToolDef[] {
  const defs: ToolDef[] = [];
  for (const group of groups) {
    const maker = TOOL_GROUP_MAP[group];
    if (!maker) continue;
    for (const def of maker()) {
      defs.push({
        ...def,
        requiresApproval: askAll || def.risk === 'write',
      });
    }
  }
  return defs;
}

export function buildToolsFor(opts: BuildToolsOpts = {}): ToolDef[] {
  const { agentId, toolGroups, askAll } = opts;

  if (agentId) {
    const def = getAgent(agentId);
    const groups = def.tools ?? ['repo', 'selfrepo', 'web'];
    return buildGroupDefs(groups, askAll ?? def.askAll ?? false);
  }

  if (toolGroups) {
    return buildGroupDefs(toolGroups, askAll ?? false);
  }

  return [];
}

export function listToolGroups(): ToolGroup[] {
  return ['repo', 'selfrepo', 'web', 'image', 'study', 'workspace', 'typescript', 'code'];
}
