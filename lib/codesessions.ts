// Coding Sessions (T23): a session is a chat with a goal. Everything shown is read from that chat's tool results.
/** `repo` is set when the session works on the app's own repository (GITHUB_REPO); empty = a new project. */
export interface CodeSession { id: string; goal: string; repo: string; createdAt: number }
export const SESSIONS_KEY = 'codesessions';
export type Stage = 'planning' | 'proposed' | 'pushed';

export interface Step { kind: 'plan' | 'files' | 'command' | 'branch' | 'push' | 'read'; text: string; ok: boolean }
export interface Summary { stage: Stage; steps: Step[]; files: string[]; commits: number }

type Part = { type?: string; toolName?: string; input?: Record<string, unknown>; output?: Record<string, unknown>; state?: string };
type Msg = { role: string; parts?: unknown };

const paths = (v: unknown): string[] => (Array.isArray(v) ? v.map((f) => String((f as { path?: unknown })?.path ?? '')).filter(Boolean) : []);
const text = (v: unknown, max = 160) => String(v ?? '').slice(0, max);

export function summarize(messages: Msg[]): Summary {
  const steps: Step[] = [];
  const files = new Set<string>();
  let stage: Stage = 'planning';
  let commits = 0;
  for (const m of messages) {
    if (m.role !== 'assistant' || !Array.isArray(m.parts)) continue;
    for (const p of m.parts as Part[]) {
      const name = p.type === 'dynamic-tool' ? p.toolName : p.type?.startsWith('tool-') ? p.type.slice(5) : undefined;
      if (!name) continue;
      const i = p.input ?? {};
      const o = p.output ?? {};
      const failed = p.state === 'output-error' || p.state === 'output-denied' || o.ok === false || o.pushed === false || typeof o.error === 'string';
      const done = p.state === 'output-available' && !failed;
      if (name === 'todoWrite') steps.push({ kind: 'plan', text: 'Plan updated', ok: done });
      else if (name === 'readRepoFile') steps.push({ kind: 'read', text: 'Read ' + text(i.path), ok: done });
      else if (name === 'createGitHubBranch') steps.push({ kind: 'branch', text: 'Branch ' + text(i.branch ?? i.name), ok: done });
      else if (name === 'runOnPhone') steps.push({ kind: 'command', text: 'Asked to run: ' + text(i.command), ok: done });
      else if (name === 'renderMultiFileWorkspace' || name === 'pushToGitHubRepo') {
        const list = paths(i.files);
        const push = name === 'pushToGitHubRepo';
        steps.push({ kind: push ? 'push' : 'files', text: (push ? 'Commit: ' + text(i.message, 100) : 'Proposed ' + list.length + ' file(s)') + (failed ? ' (failed)' : ''), ok: done });
        if (done) {
          list.forEach((f) => files.add(f));
          if (push) {
            commits++;
            stage = 'pushed';
          } else if (stage === 'planning') stage = 'proposed';
        }
      }
    }
  }
  return { stage, steps, files: [...files], commits };
}

export function report(s: CodeSession, sum: Summary): string {
  return [
    '# Coding session: ' + s.goal,
    '',
    '- Repository: ' + (s.repo || 'none'),
    '- Started: ' + new Date(s.createdAt).toISOString(),
    '- Stage: ' + sum.stage + ' (deployment is not tracked here)',
    '- Commits pushed: ' + sum.commits,
    '',
    '## Files',
    ...(sum.files.length ? sum.files.map((f) => '- ' + f) : ['- none']),
    '',
    '## Steps',
    ...(sum.steps.length ? sum.steps.map((x) => '- [' + (x.ok ? 'x' : ' ') + '] ' + x.text) : ['- none yet']),
    '',
  ].join('\n');
}

export function firstMessage(goal: string, existing: boolean): string {
  return existing
    ? 'Coding session. Goal: ' + goal + '\nThis is about the existing code in my repository. Read the files you need, show a short plan, then make small changes. Do not push without my approval.'
    : 'Coding session. Goal: ' + goal + '\nThis is a new project: build it from scratch and do not open any repository. Give a short plan, then the files with a Preview.';
}

export const PROGRESS: Record<Stage, number> = { planning: 1, proposed: 2, pushed: 3 };

export interface Workspace { title: string; files: { path: string; content: string }[] }

/** The newest version of every file the session made, for the Result tab. */
export function latestFiles(messages: Msg[]): Workspace | null {
  const files = new Map<string, string>();
  let title = '';
  for (const m of messages) {
    if (m.role !== 'assistant' || !Array.isArray(m.parts)) continue;
    for (const p of m.parts as Part[]) {
      if (p.type !== 'tool-renderMultiFileWorkspace' || p.state !== 'output-available') continue;
      const out = p.output as { title?: unknown; files?: unknown } | undefined;
      if (!Array.isArray(out?.files)) continue;
      title = String(out?.title ?? title);
      for (const f of out.files as { path?: unknown; content?: unknown }[]) if (typeof f?.path === 'string' && typeof f.content === 'string') files.set(f.path, f.content);
    }
  }
  return files.size ? { title: title || 'Files', files: [...files].map(([path, content]) => ({ path, content })) } : null;
}

/** A patch that adds the session's files (`git apply`). Only for new projects: there is no original to compare with. */
export function toPatch(files: { path: string; content: string }[]): string {
  return files
    .filter((f) => !/(^\/|\.\.|[\r\n])/.test(f.path))
    .map((f) => {
      const lines = f.content.split('\n');
      const complete = lines.at(-1) === '';
      if (complete) lines.pop();
      const head = 'diff --git a/' + f.path + ' b/' + f.path + '\nnew file mode 100644\n';
      if (!lines.length) return head;
      return head + '--- /dev/null\n+++ b/' + f.path + '\n@@ -0,0 +1,' + lines.length + ' @@\n' + lines.map((l) => '+' + l).join('\n') + '\n' + (complete ? '' : '\\ No newline at end of file\n');
    })
    .join('');
}
