import { z } from 'zod';
import { tool } from 'ai';
import { edithCodeManager } from '../edith-code/manager';
import { syncIn, syncOut } from '../edith-code/sync';

export const createCodingSession = tool({
  description: 'Create a new coding session for the user to work on a coding task',
  inputSchema: z.object({
    title: z.string().describe('Title of the coding session'),
    goal: z.string().describe('Goal or description of the coding task'),
    repository: z.string().optional().describe('GitHub repository in owner/repo format'),
    branch: z.string().optional().describe('Branch name to work on'),
    mode: z.enum(['plan', 'build']).default('plan').describe('Session mode: plan (read-only) or build (mutating)'),
  }),
  execute: async ({ title, goal, repository, branch, mode }) => {
    await syncIn();
    const session = edithCodeManager.createSession({
      userId: 'local',
      title,
      goal,
      repository,
      branch,
      mode,
      workspacePath: process.cwd(),
    });
    await syncOut();
    return {
      sessionId: session.id,
      title: session.title,
      goal: session.goal,
      mode: session.mode,
      status: session.status,
      message: `Created coding session "${title}" (ID: ${session.id}) in ${mode} mode. You can now open the TUI with 'edith code' to work on this session.`,
    };
  },
});

export const listCodingSessions = tool({
  description: 'List all coding sessions for the current user',
  inputSchema: z.object({}),
  execute: async () => {
    await syncIn();
    const sessions = edithCodeManager.listSessions('local');
    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        title: s.title,
        goal: s.goal,
        mode: s.mode,
        status: s.status,
        repository: s.repository,
        branch: s.branch,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
    };
  },
});

export const getCodingSession = tool({
  description: 'Get details of a specific coding session',
  inputSchema: z.object({
    sessionId: z.string().describe('ID of the coding session to retrieve'),
  }),
  execute: async ({ sessionId }) => {
    await syncIn();
    const session = edithCodeManager.getSession(sessionId);
    if (!session) {
      return { error: 'Session not found' };
    }
    const fileChanges = edithCodeManager.getFileChanges(sessionId);
    const actions = edithCodeManager.getActions(sessionId);
    const diffSummary = edithCodeManager.getDiffSummary(sessionId);
    return {
      session,
      fileChanges,
      actions,
      diffSummary,
    };
  },
});

export const setCodingSessionMode = tool({
  description: 'Change the mode of a coding session (plan or build)',
  inputSchema: z.object({
    sessionId: z.string().describe('ID of the coding session'),
    mode: z.enum(['plan', 'build']).describe('New mode for the session'),
  }),
  execute: async ({ sessionId, mode }) => {
    await syncIn();
    const session = edithCodeManager.setMode(sessionId, mode);
    if (!session) {
      return { error: 'Session not found' };
    }
    await syncOut();
    return {
      session,
      message: `Session mode changed to ${mode}`,
    };
  },
});

export const approveCodingSession = tool({
  description: 'Approve or deny a build mode coding session',
  inputSchema: z.object({
    sessionId: z.string().describe('ID of the coding session'),
    approved: z.boolean().describe('Whether to approve the session'),
  }),
  execute: async ({ sessionId, approved }) => {
    await syncIn();
    const session = edithCodeManager.setApproval(sessionId, approved);
    if (!session) {
      return { error: 'Session not found' };
    }
    await syncOut();
    return {
      session,
      message: approved ? 'Build session approved' : 'Build session denied',
    };
  },
});