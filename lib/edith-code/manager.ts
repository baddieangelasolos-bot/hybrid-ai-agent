/**
 * EDITH Code - Terminal Coding Agent TUI (Part Two)
 * Runs in Termux/PRoot Ubuntu via `edith code`
 * Full-screen terminal UI modeled on Claude Code / Kilo Code / Hermes Agent
 * Plan (read-only) vs Build (mutating) modes — server-enforced
 * Mobile-responsive (38-50 col) and desktop layouts
 * Diff cards, approval modals, task status cards
 */

import type { AgentId } from '../agents';
import { defaultTaskQueue } from '../tasks/queue';
import { TaskStatus } from '../tasks/types';
import { createBranch, mergeBranch, generateBranchName, getGitHubConfig } from '../github';
import type { TaskRecord } from '../tasks/types';

export interface CodeSession {
  id: string;
  userId: string;
  title: string;
  goal: string;
  repository?: string;
  branch?: string;
  workspacePath?: string;
  mode: 'plan' | 'build';
  status: TaskStatus;
  currentFile?: string;
  changedFiles: string[];
  diffSummary?: string;
  planSummary?: string;
  testResults?: string;
  requiresApproval: boolean;
  approved: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CodeFileChange {
  id: string;
  path: string;
  status: 'added' | 'modified' | 'deleted';
  oldContent?: string;
  newContent?: string;
  diff?: string;
  requiresApproval: boolean;
}

export interface CodeAction {
  id: string;
  type: 'read' | 'write' | 'edit' | 'delete' | 'run' | 'test' | 'approve' | 'deny';
  target?: string;
  value?: string;
  status: 'pending' | 'completed' | 'failed' | 'waiting_approval';
  result?: string;
  timestamp: number;
}

export interface TuiLayout {
  cols: number;
  rows: number;
  isMobile: boolean;
  showSidebar: boolean;
  activePanel: 'files' | 'diff' | 'chat' | 'terminal' | 'tasks';
}

/**
 * EDITH Code TUI Manager - manages coding sessions, file changes, and TUI state.
 */
export class EdithCodeManager {
  private sessions: Map<string, CodeSession> = new Map();
  private fileChanges: Map<string, CodeFileChange[]> = new Map();
  private actions: Map<string, CodeAction[]> = new Map();
  private initialized = false;

  /** Initialize storage and load sessions. */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    const { syncIn } = await import('./sync');
    await syncIn();
    this.initialized = true;
  }

  /** Create a new coding session. */
  createSession(opts: {
    userId: string;
    title: string;
    goal: string;
    repository?: string;
    branch?: string;
    workspacePath?: string;
    mode?: 'plan' | 'build';
  }): CodeSession {
    const session: CodeSession = {
      id: crypto.randomUUID(),
      userId: opts.userId,
      title: opts.title,
      goal: opts.goal,
      repository: opts.repository,
      branch: opts.branch,
      workspacePath: opts.workspacePath,
      mode: opts.mode ?? 'plan',
      status: 'queued',
      changedFiles: [],
      requiresApproval: opts.mode === 'build' ? true : false,
      approved: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.sessions.set(session.id, session);
    this.fileChanges.set(session.id, []);
    this.actions.set(session.id, []);
    return session;
  }

  /** Get a session by ID. */
  getSession(id: string): CodeSession | undefined {
    return this.sessions.get(id);
  }

  /** List all sessions for a user. */
  listSessions(userId: string): CodeSession[] {
    return [...this.sessions.values()].filter((s) => s.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Find the task associated with a coding session by metadata.sessionId. */
  private findAssociatedTask(sessionId: string): TaskRecord | undefined {
    const allTasks = defaultTaskQueue.getStore().listAll();
    return allTasks.find((task) => task.metadata?.sessionId === sessionId);
  }

  /** Update session mode (plan/build). Server-enforced: build requires approval. */
  setMode(sessionId: string, mode: 'plan' | 'build'): CodeSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    session.mode = mode;
    session.requiresApproval = mode === 'build';
    if (mode === 'build') session.approved = false; // reset approval on mode change
    session.updatedAt = Date.now();

    // Sync with task system
    const task = this.findAssociatedTask(sessionId);
    if (task) {
      if (mode === 'build') {
        defaultTaskQueue.getStore().setStatus(task.id, 'waiting_approval');
        defaultTaskQueue.getStore().update(task.id, { requiresApproval: true, approved: false });
      } else {
        defaultTaskQueue.getStore().update(task.id, { requiresApproval: false, approved: true });
      }
    }

    return session;
  }

  /** Approve or deny a build session. */
  setApproval(sessionId: string, approved: boolean): CodeSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    session.approved = approved;
    if (approved) session.status = 'running';
    session.updatedAt = Date.now();

    // Sync with task system
    const task = this.findAssociatedTask(sessionId);
    if (task) {
      if (approved) {
        defaultTaskQueue.getStore().setStatus(task.id, 'running');
        defaultTaskQueue.getStore().update(task.id, { approved: true });
      } else {
        defaultTaskQueue.getStore().setStatus(task.id, 'cancelled');
        defaultTaskQueue.getStore().update(task.id, { approved: false });
      }
    }

    return session;
  }

  /** Update session status. */
  setStatus(sessionId: string, status: TaskStatus): CodeSession | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    session.status = status;
    session.updatedAt = Date.now();
    return session;
  }

  /** Record a file change. */
  addFileChange(sessionId: string, change: Omit<CodeFileChange, 'id' | 'status'> & { status: CodeFileChange['status'] }): CodeFileChange {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);

    const fileChange: CodeFileChange = {
      id: crypto.randomUUID(),
      ...change,
      requiresApproval: session.mode === 'build',
    };
    const changes = this.fileChanges.get(sessionId) ?? [];
    changes.push(fileChange);
    this.fileChanges.set(sessionId, changes);

    if (!session.changedFiles.includes(change.path)) {
      session.changedFiles.push(change.path);
    }
    session.updatedAt = Date.now();
    return fileChange;
  }

  /** Get file changes for a session. */
  getFileChanges(sessionId: string): CodeFileChange[] {
    return this.fileChanges.get(sessionId) ?? [];
  }

  /** Record a TUI action. */
  addAction(sessionId: string, action: Omit<CodeAction, 'id' | 'timestamp'>): CodeAction {
    const codeAction: CodeAction = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      ...action,
    };
    const actions = this.actions.get(sessionId) ?? [];
    actions.push(codeAction);
    this.actions.set(sessionId, actions);
    return codeAction;
  }

  /** Get actions for a session. */
  getActions(sessionId: string): CodeAction[] {
    return this.actions.get(sessionId) ?? [];
  }

  /** Get TUI layout for given terminal dimensions. */
  getLayout(cols: number, rows: number): TuiLayout {
    const isMobile = cols < 60 || rows < 20;
    return {
      cols,
      rows,
      isMobile,
      showSidebar: !isMobile,
      activePanel: isMobile ? 'files' : 'files',
    };
  }

  /** Get diff summary for a session. */
  getDiffSummary(sessionId: string): { added: number; modified: number; deleted: number; totalLines: number } {
    const changes = this.getFileChanges(sessionId);
    let added = 0, modified = 0, deleted = 0, totalLines = 0;
    for (const c of changes) {
      if (c.status === 'added') added++;
      else if (c.status === 'modified') modified++;
      else if (c.status === 'deleted') deleted++;
      if (c.diff) totalLines += c.diff.split('\n').length;
    }
    return { added, modified, deleted, totalLines };
  }

  /** Check if build mode is allowed (requires approval). */
  canBuild(sessionId: string): { allowed: boolean; reason?: string } {
    const session = this.sessions.get(sessionId);
    if (!session) return { allowed: false, reason: 'Session not found' };
    if (session.mode === 'plan') return { allowed: false, reason: 'Session is in plan mode. Switch to build mode first.' };
    if (!session.approved && session.requiresApproval) return { allowed: false, reason: 'Build mode requires approval' };
    return { allowed: true };
  }

  /** Create a feature branch for the session via GitHub API. */
  async createFeatureBranch(sessionId: string): Promise<string> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);
    if (!session.repository) throw new Error('Session has no repository configured');

    const config = getGitHubConfig();
    if (!config) throw new Error('GitHub not configured: set GITHUB_TOKEN and GITHUB_REPO');

    const [owner, repo] = session.repository.split('/');
    if (!owner || !repo) throw new Error('Invalid repository format (expected owner/repo)');

    const branchName = generateBranchName(sessionId, session.title);
    await createBranch(owner, repo, branchName, config.branch ?? 'main');

    session.branch = branchName;
    session.updatedAt = Date.now();
    return branchName;
  }

  /** Merge the feature branch and close the session. */
  async mergeFeatureBranch(sessionId: string): Promise<{ merged: boolean; prUrl?: string }> {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error(`Session ${sessionId} not found`);
    if (!session.repository) throw new Error('Session has no repository configured');
    if (!session.branch) throw new Error('Session has no feature branch to merge');

    const config = getGitHubConfig();
    if (!config) throw new Error('GitHub not configured: set GITHUB_TOKEN and GITHUB_REPO');

    const [owner, repo] = session.repository.split('/');
    if (!owner || !repo) throw new Error('Invalid repository format (expected owner/repo)');

    const title = `Merge ${session.branch}: ${session.title}`;
    const body = `Automated merge from EDITH Code session: ${session.goal}`;

    const result = await mergeBranch(owner, repo, session.branch, config.branch ?? 'main', title, body);

    if (result.merged) {
      session.status = 'completed';
      session.updatedAt = Date.now();
    }

    return result;
  }
}

export const edithCodeManager = new EdithCodeManager();
