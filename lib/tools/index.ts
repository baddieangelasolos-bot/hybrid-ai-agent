import { z } from 'zod';
import { getAgent, listAgents, AgentId, ToolGroup } from '../agents';
import {
  getGitHubMe,
  listRepoFiles,
  readRepoFile,
  pushToGitHubRepo,
  createGitHubBranch,
  manageGitHubPullRequest,
} from './github';
import { webSearch, readWebPage } from './web';
import { generateImageTool } from './image';
import { makeQuiz, makeFlashcards } from './study';
import { saveMemoryFact, findSimilarFacts, mergeSimilarFacts, manageMemoryCategory, searchMemoryByCategory, getMemoryCategories, getCategoryInsights } from './core/memory';
import { renderMultiFileWorkspace } from './core/workspace';
import { deepResearch, quickResearch, verifyClaims, multiSearch, readPage } from './research';
import { delegateTask, delegateParallel } from './core/delegate';
import { createCodingSession, listCodingSessions, getCodingSession, setCodingSessionMode, approveCodingSession } from './coding';
import {
  browserNavigate,
  browserClick,
  browserFill,
  browserExtract,
  browserScreenshot,
  browserGetConsole,
  browserGetNetwork,
  browserWait,
  browserClose,
} from './browser';

function toToolDef(tool: any, risk: 'read' | 'write' = 'read'): ToolDef {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    fn: async (args: any) => {
      return await tool.execute(args);
    },
    risk,
    requiresApproval: risk === 'write',
  };
}

const TOOL_GROUP_MAP: Record<ToolGroup, () => ToolDef[]> = {
  repo: () => [
    toToolDef(getGitHubMe, 'read'),
    toToolDef(listRepoFiles, 'read'),
    toToolDef(readRepoFile, 'read'),
    toToolDef(pushToGitHubRepo, 'write'),
    toToolDef(createGitHubBranch, 'write'),
    toToolDef(manageGitHubPullRequest, 'write'),
  ],
  selfrepo: () => [
    toToolDef(listRepoFiles, 'read'),
    toToolDef(readRepoFile, 'read'),
  ],
  web: () => [toToolDef(webSearch, 'read'), toToolDef(readWebPage, 'read')],
  browser: () => [
    toToolDef(browserNavigate, 'write'),
    toToolDef(browserClick, 'write'),
    toToolDef(browserFill, 'write'),
    toToolDef(browserExtract, 'read'),
    toToolDef(browserScreenshot, 'read'),
    toToolDef(browserGetConsole, 'read'),
    toToolDef(browserGetNetwork, 'read'),
    toToolDef(browserWait, 'read'),
    toToolDef(browserClose, 'write'),
  ],
  image: () => [toToolDef(generateImageTool, 'write')],
  study: () => [toToolDef(makeQuiz, 'read'), toToolDef(makeFlashcards, 'read')],
  workspace: () => [
    toToolDef(saveMemoryFact, 'write'),
    toToolDef(renderMultiFileWorkspace, 'read'),
    toToolDef(findSimilarFacts, 'read'),
    toToolDef(mergeSimilarFacts, 'write'),
    toToolDef(manageMemoryCategory, 'write'),
    toToolDef(searchMemoryByCategory, 'read'),
    toToolDef(getMemoryCategories, 'read'),
    toToolDef(getCategoryInsights, 'read'),
  ],
  coding: () => [
    toToolDef(createCodingSession, 'write'),
    toToolDef(listCodingSessions, 'read'),
    toToolDef(getCodingSession, 'read'),
    toToolDef(setCodingSessionMode, 'write'),
    toToolDef(approveCodingSession, 'write'),
  ],
  research: () => [
    toToolDef(deepResearch, 'read'),
    toToolDef(quickResearch, 'read'),
    toToolDef(verifyClaims, 'read'),
    toToolDef(multiSearch, 'read'),
    toToolDef(readPage, 'read'),
  ],
  delegate: () => [
    toToolDef(delegateTask, 'read'),
    toToolDef(delegateParallel, 'read'),
  ],
  utility: () => [],
  files: () => [],
  board: () => [],
  mcp: () => [],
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

export type Toolset = ToolDef[];

export interface ToolSetResolved {
  activeNames: string[];
  tools: Record<string, ToolDef>;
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
  return ['repo', 'selfrepo', 'web', 'browser', 'image', 'study', 'workspace', 'research', 'delegate', 'utility', 'files', 'board', 'mcp', 'coding'];
}