import { tool } from 'ai';
import { z } from 'zod';
import { edithCodeManager } from '../../edith-code/manager';
import { defaultTaskQueue } from '../../tasks/queue';

export const renderMultiFileWorkspace = tool({
  description: 'Show generated files to the user in the multi-file workspace with copy buttons and a live preview for HTML/React. Use after producing code. Optionally connects to a coding session for tracking.',
  inputSchema: z.object({
    title: z.string().min(1).max(80),
    files: z.array(z.object({ path: z.string().min(1).max(200), content: z.string().max(100000) })).min(1).max(20),
    sessionId: z.string().optional().describe('Optional coding session ID to track these files in'),
    userId: z.string().optional().describe('User ID for creating new session if sessionId not provided'),
    goal: z.string().optional().describe('Goal description for new session creation'),
    repository: z.string().optional().describe('Repository for new session (owner/repo)'),
  }),
  execute: async ({ title, files, sessionId, userId, goal, repository }) => {
    // Track which session we're using
    let activeSessionId = sessionId;
    let isNewSession = false;

    // Create new session if needed
    if (!activeSessionId && userId) {
      const session = edithCodeManager.createSession({
        userId,
        title: title || 'Code Session',
        goal: goal || 'Generated code from agent',
        repository,
        mode: 'build',
      });
      activeSessionId = session.id;
      isNewSession = true;

      // Also create a task for tracking
      defaultTaskQueue.enqueue({
        userId,
        title: `Code Session: ${title}`,
        type: 'coding',
        description: goal || 'Generated code from agent',
        requiresApproval: true,
        metadata: { source: 'workspace', sessionId: session.id },
      });
    }

    // Record file changes in the session
    if (activeSessionId) {
      for (const file of files) {
        // Try to get existing content to generate a proper diff
        const existingChanges = edithCodeManager.getFileChanges(activeSessionId);
        const existing = existingChanges.find((c) => c.path === file.path);
        
        edithCodeManager.addFileChange(activeSessionId, {
          path: file.path,
          status: existing ? 'modified' : 'added',
          oldContent: existing?.newContent,
          newContent: file.content,
          diff: existing ? generateDiff(existing.newContent, file.content) : undefined,
          requiresApproval: true,
        });
      }
    }

    return { title, files, sessionId: activeSessionId, isNewSession };
  },
});

function generateDiff(oldContent: string | undefined, newContent: string): string {
  if (!oldContent) return `+ ${newContent.split('\n').join('\n+ ')}`;
  
  const oldLines = oldContent.split('\n');
  const newLines = newContent.split('\n');
  const maxLen = Math.max(oldLines.length, newLines.length);
  
  let diff = '';
  for (let i = 0; i < maxLen; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    
    if (oldLine === newLine) {
      diff += `  ${newLine}\n`;
    } else if (oldLine === undefined) {
      diff += `+ ${newLine}\n`;
    } else if (newLine === undefined) {
      diff += `- ${oldLine}\n`;
    } else {
      diff += `- ${oldLine}\n+ ${newLine}\n`;
    }
  }
  return diff;
}