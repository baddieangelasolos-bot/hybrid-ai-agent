// `edith status` and `edith tasks`: what the runner on this phone is doing. Reads local files only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { redact } from '../src/redact.mjs';

export function jobList(dataDir, limit = 10) {
  let ids = [];
  try { ids = fs.readdirSync(path.join(dataDir, 'jobs')); } catch { return []; }
  const jobs = ids.flatMap((id) => {
    try { return [JSON.parse(fs.readFileSync(path.join(dataDir, 'jobs', id, 'job.json'), 'utf8'))]; } catch { return []; }
  });
  return jobs.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

export const jobLine = (j) => new Date(j.createdAt).toLocaleString() + '  ' + j.status + '  ' + redact(String(j.command)).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').slice(0, 60);

export async function runnerUp(port, fetcher = fetch) {
  try { return (await (await fetcher('http://127.0.0.1:' + port + '/health', { signal: AbortSignal.timeout(3000) })).json()).ok === true; } catch { return false; }
}

if (process.argv[1]?.endsWith('local.mjs')) {
  const dir = process.env.EDITH_RUNNER_DATA || path.join(os.homedir(), '.edith-runner');
  if (process.argv[2] === 'status') console.log((await runnerUp(process.env.EDITH_RUNNER_PORT || 8787)) ? 'Runner: running' : 'Runner: not running. Start it with: edith cli');
  else console.log(jobList(dir).map(jobLine).join('\n') || 'No tasks yet.');
}
