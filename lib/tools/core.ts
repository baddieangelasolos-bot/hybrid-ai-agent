import { tool } from 'ai';
import { z } from 'zod';
import { redactSecrets } from '../security';

export const saveMemoryFact = tool({
  description: 'Save ONE durable fact or preference about the user to long-term memory (for example language, stack, goals). Never save secrets or one-off details.',
  inputSchema: z.object({
    fact: z.string().min(3).max(300).refine((f) => redactSecrets(f) === f, { message: 'Refused: the text looks like a secret.' }),
    tag: z.enum(['preference', 'profile', 'project', 'decision', 'summary', 'working', 'other']).default('other').describe('preference/profile = long-term about the user; project/decision = about their work; summary = a finished chat in one line; working = a short-lived note that expires after 24 hours; other.'),
  }),
  // No execute on purpose: the server cannot write to the user's storage. The browser saves the fact, reads it back, and only then reports
  // the real result to the model (see saveFactVerified in lib/memory.ts and onToolCall in components/AppProviders.tsx).
});

export const renderMultiFileWorkspace = tool({
  description: 'Show generated files to the user in the multi-file workspace with copy buttons and a live preview for HTML/React. Use after producing code.',
  inputSchema: z.object({
    title: z.string().min(1).max(80),
    files: z.array(z.object({ path: z.string().min(1).max(200), content: z.string().max(100000) })).min(1).max(20),
  }),
  execute: async ({ title, files }) => ({ title, files }),
});
