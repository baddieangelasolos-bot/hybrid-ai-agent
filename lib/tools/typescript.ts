import { z } from 'zod';
import { execSync } from 'child_process';

export const typescriptToolDefs = [
  {
    name: 'typescriptCheck',
    description: 'Run TypeScript type-check (tsc --noEmit) on the codebase to catch type errors before pushing. Returns OK if clean, or a list of errors if any.',
    inputSchema: z.object({
      files: z.array(z.string()).optional().describe('Specific files to check (optional; defaults to whole project)'),
    }),
    risk: 'read' as const,
    fn: async ({ files }: { files?: string[] }) => {
      try {
        const cmd = files && files.length > 0
          ? `npx tsc --noEmit ${files.join(' ')}`
          : 'npx tsc --noEmit';
        const output = execSync(cmd, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, cwd: process.cwd() });
        return { ok: true, output: output || 'No TypeScript errors found.' };
      } catch (err) {
        const eo = (err as { stdout?: unknown; stderr?: unknown });
        const stdout = eo.stdout ? String(eo.stdout) : '';
        const stderr = eo.stderr ? String(eo.stderr) : '';
        return {
          ok: false,
          error: stdout || stderr || String(err),
          output: '',
        };
      }
    },
  },
];