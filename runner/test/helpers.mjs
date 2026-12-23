import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JobManager } from '../src/jobs.mjs';
import { signApproval } from '../src/util.mjs';

export const SECRET = 'test-secret-'.padEnd(48, 'x');
export const DEVICE = 'dev_testdevice1';

export function setup(opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-runner-'));
  const dataDir = path.join(root, 'data');
  const base = path.join(root, 'ws');
  const ws = path.join(base, 'project');
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(ws, { recursive: true });
  const events = [];
  const manager = new JobManager({ dataDir, allowedBase: base, deviceId: DEVICE, secret: SECRET, onEvent: (e) => events.push(e), limits: { killGraceMs: 400, pipeGraceMs: 300, minFreeDisk: 0, minFreeMem: 0, ...(opts.limits || {}) }, callbacksEnabled: !!opts.callbacksEnabled });
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  return { root, dataDir, base, ws, manager, events, cleanup };
}

export function approve(ws, over = {}) {
  const now = Date.now();
  const a = { approvalId: 'apr_1', taskId: 'task_1', userId: 'user_1', conversationId: 'conv_1', deviceId: DEVICE, workspaceRoot: ws, executionMode: 'build', approvedAt: now, expiresAt: now + 600_000, actionSummary: 'test', commandClasses: ['read', 'build-test', 'filesystem-mutate', 'other'], ...over };
  a.sig = signApproval(SECRET, a);
  return a;
}

export const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); }
  throw new Error('timed out waiting');
};
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
