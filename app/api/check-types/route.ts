import { requireAuth } from '@/lib/auth';
import { spawn } from 'child_process';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const denied = requireAuth(req);
  if (denied) return denied;

  return new Promise<NextResponse>((resolve) => {
    const proc = spawn('npx', ['tsc', '--noEmit'], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (d) => (stdout += d.toString()));
    proc.stderr.on('data', (d) => (stderr += d.toString()));

    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      resolve(
        NextResponse.json({ success: false, error: 'TypeScript check timed out after 30s' }, { status: 504 })
      );
    }, 30000);

    proc.on('close', (code) => {
      clearTimeout(timeout);
      const errorRegex = /^(.+?) \((\d+),(\d+)\):\s+(error|warning) TS(\d+):\s+(.+)$/gm;
      const errors = [];
      let match;
      while ((match = errorRegex.exec(stdout)) !== null) {
        errors.push({
          file: match[1],
          line: parseInt(match[2], 10),
          column: parseInt(match[3], 10),
          severity: match[4],
          code: parseInt(match[5], 10),
          message: match[6].trim(),
        });
      }
      resolve(
        NextResponse.json({ success: code === 0, stdout, stderr, errors, timestamp: new Date().toISOString() })
      );
    });
  });
}
