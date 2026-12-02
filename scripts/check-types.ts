import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const reportDir = path.join(process.cwd(), 'reports');
if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });

const proc = spawn('npx', ['tsc', '--noEmit'], {
  cwd: process.cwd(),
  stdio: ['pipe', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';

proc.stdout.on('data', (d) => (stdout += d.toString()));
proc.stderr.on('data', (d) => (stderr += d.toString()));

proc.on('close', (code) => {
  // TS error format: file(line,col): error TSxxxx: message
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

  const report = {
    success: code === 0,
    stdout,
    stderr,
    errors,
    timestamp: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(reportDir, 'ts-errors.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  process.exit(code ?? 0);
});
