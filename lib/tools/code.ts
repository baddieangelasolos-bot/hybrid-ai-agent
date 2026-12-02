import { z } from 'zod';
import { execSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TIMEOUT_DEFAULT_MS = 30_000;
const TIMEOUT_MAX_MS = 120_000;
const MAX_BUFFER = 10 * 1024 * 1024;

function runCommand(cmd: string, timeoutMs: number): { ok: boolean; output: string; error?: string } {
  try {
    const output = execSync(cmd, {
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER,
      timeout: timeoutMs,
      cwd: process.cwd(),
      shell: '/bin/bash',
    });
    return { ok: true, output: output || '(no output)' };
  } catch (err) {
    const eo = err as { stdout?: unknown; stderr?: unknown };
    const stdout = eo.stdout ? String(eo.stdout) : '';
    const stderr = eo.stderr ? String(eo.stderr) : '';
    return {
      ok: false,
      output: stdout || '',
      error: stderr || String(err),
    };
  }
}

export const codeToolDefs = [
  {
    name: 'codeExec',
    description: 'Execute code in a temporary subprocess and return stdout/stderr. Supported languages: node (JavaScript), python, bash, shell. Use it to run calculations, transform data, or verify logic. Every call requires user approval before running.',
    inputSchema: z.object({
      language: z.enum(['node', 'python', 'bash', 'shell']).describe('Programming language to run.'),
      code: z.string().min(1).max(5000).describe('Source code to execute.'),
      timeoutMs: z.number().int().min(1000).max(TIMEOUT_MAX_MS).default(TIMEOUT_DEFAULT_MS).describe('Execution timeout in milliseconds.'),
    }),
    risk: 'write' as const,
    requiresApproval: true,
    fn: async ({ language, code, timeoutMs }: { language: string; code: string; timeoutMs: number }) => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-code-'));
      try {
        let cmd: string;
        if (language === 'node') {
          const file = path.join(tmpDir, 'script.js');
          fs.writeFileSync(file, code);
          cmd = `node \"${file}\"`;
        } else if (language === 'python') {
          const file = path.join(tmpDir, 'script.py');
          fs.writeFileSync(file, code);
          cmd = `python3 \"${file}\"`;
        } else {
          const file = path.join(tmpDir, 'script.sh');
          fs.writeFileSync(file, code);
          fs.chmodSync(file, 0o700);
          cmd = `bash \"${file}\"`;
        }
        return runCommand(cmd, timeoutMs);
      } finally {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // best-effort cleanup
        }
      }
    },
  },
];