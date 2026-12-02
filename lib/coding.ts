'use client';

import { storage } from './storage';

/**
 * Persistent coding-session workspace. Sessions are metadata: goal, repository context,
 * plan, files, logs, test results, checkpoints and approval history. Actual code changes
 * happen through the Coder agent and GitHub tools; this record keeps the state resumeable
 * and the patch exportable.
 */

export type CodingStatus = 'draft' | 'planned' | 'in_progress' | 'changes_proposed' | 'changes_applied' | 'committed' | 'pushed' | 'deployed' | 'paused' | 'failed';

export const CODING_STATUS_ORDER: CodingStatus[] = ['draft', 'planned', 'in_progress', 'changes_proposed', 'changes_applied', 'committed', 'pushed', 'deployed'];

export type ProtectedOperation = 'merge' | 'push_protected' | 'secrets' | 'deploy';

export interface CodingLogEntry {
  at: number;
  message: string;
}

export interface CodingTestResult {
  at: number;
  name: string;
  ok: boolean;
  detail: string;
}

export interface CodingCheckpoint {
  at: number;
  label: string;
  patch: string | null;
}

export interface CodingApproval {
  at: number;
  kind: ProtectedOperation;
  decision: 'approved' | 'rejected';
}

export interface CodingSession {
  id: string;
  title: string;
  goal: string;
  repo: string | null;
  branch: string | null;
  baseCommit: string | null;
  status: CodingStatus;
  plan: string;
  decisions: string[];
  filesInspected: string[];
  filesChanged: string[];
  logs: CodingLogEntry[];
  testResults: CodingTestResult[];
  checkpoints: CodingCheckpoint[];
  approvals: CodingApproval[];
  taskId: string | null;
  createdAt: number;
  updatedAt: number;
}

const INDEX_KEY = 'coding/sessions';
const sessionKey = (id: string) => 'coding/session/' + id;

export async function listSessions(): Promise<CodingSession[]> {
  const r = await storage.load<CodingSession[]>(INDEX_KEY);
  return Array.isArray(r.value) ? r.value.sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export async function loadSession(id: string): Promise<CodingSession | null> {
  const r = await storage.load<CodingSession>(sessionKey(id));
  return r.value ?? null;
}

async function writeIndex(sessions: CodingSession[]): Promise<void> {
  await storage.save(INDEX_KEY, sessions.slice(0, 100));
}

export async function createSession(input: { title: string; goal: string; repo?: string | null; branch?: string | null; baseCommit?: string | null }): Promise<CodingSession> {
  const now = Date.now();
  const session: CodingSession = {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 100) || 'Coding session',
    goal: input.goal.trim().slice(0, 4000),
    repo: input.repo?.trim() || null,
    branch: input.branch?.trim() || null,
    baseCommit: input.baseCommit?.trim() || null,
    status: 'draft',
    plan: '',
    decisions: [],
    filesInspected: [],
    filesChanged: [],
    logs: [{ at: now, message: 'Session created' }],
    testResults: [],
    checkpoints: [],
    approvals: [],
    taskId: null,
    createdAt: now,
    updatedAt: now,
  };
  await storage.save(sessionKey(session.id), session);
  await writeIndex([session, ...(await listSessions())]);
  return session;
}

export async function updateSession(id: string, patch: Partial<Omit<CodingSession, 'id' | 'createdAt'>>): Promise<CodingSession | null> {
  const current = await loadSession(id);
  if (!current) return null;
  const next: CodingSession = { ...current, ...patch, id, createdAt: current.createdAt, updatedAt: Date.now() };
  await storage.save(sessionKey(id), next);
  const sessions = await listSessions();
  await writeIndex(sessions.map((s) => (s.id === id ? next : s)));
  return next;
}

export async function appendLog(id: string, message: string): Promise<CodingSession | null> {
  const current = await loadSession(id);
  if (!current) return null;
  return updateSession(id, { logs: [...current.logs, { at: Date.now(), message: message.slice(0, 500) }].slice(-200) });
}

export async function deleteSession(id: string): Promise<void> {
  await storage.save(sessionKey(id), null);
  await writeIndex((await listSessions()).filter((s) => s.id !== id));
}

/** Plain-text unified diff style export of the recorded patch, or a session report when no patch exists. */
export function exportSessionText(session: CodingSession): string {
  const patch = session.checkpoints.filter((c) => c.patch).at(-1)?.patch;
  if (patch) return patch;
  return [
    '# Coding session report: ' + session.title,
    'Goal: ' + session.goal,
    'Repository: ' + (session.repo ?? '-') + ' branch: ' + (session.branch ?? '-') + ' base: ' + (session.baseCommit ?? '-'),
    'Status: ' + session.status,
    '',
    '## Plan',
    session.plan || '(no plan recorded)',
    '',
    '## Files changed',
    ...(session.filesChanged.length ? session.filesChanged.map((f) => '- ' + f) : ['- none recorded']),
    '',
    '## Logs',
    ...session.logs.map((l) => '- ' + new Date(l.at).toISOString() + ' ' + l.message),
  ].join('\n');
}

/** Protected operations always need an explicit user decision before they are recorded as done. */
export function requiresApproval(status: CodingStatus, target: CodingStatus): ProtectedOperation | null {
  if (target === 'pushed' && status === 'committed') return 'push_protected';
  if (target === 'deployed') return 'deploy';
  return null;
}
