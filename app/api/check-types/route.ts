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

    proc.on('close', (code) => {
      const errors = stdout.split('\n').filter((line) => line.includes('error TS'));
      resolve(
        NextResponse.json({
          success: code === 0,
          stdout,
          stderr,
          errors,
          timestamp: new Date().toISOString(),
        })
      );
    });
  });
}
