import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const reportDir = path.join(process.cwd(), 'reports');
if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });

const proc = spawn('npx', ['tsc', '--noEmit'], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
let stdout = '';
let stderr = '';

proc.stdout.on('data', (d) => (stdout += d.toString()));
proc.stderr.on('data', (d) => (stderr += d.toString()));

proc.on('close', (code) => {
  const errors = stdout.split('\n').filter((line) => line.includes('error TS'));
  const report = {
    success: code === 0,
    stdout,
    stderr,
    errors,
    timestamp: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(reportDir, 'ts-errors.json'), JSON.stringify(report, null, 2));
  process.exit(code ?? 0);
});
