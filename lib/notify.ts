// Notification center logic (T24): pure functions, stored on this device by components/Notifications.tsx.
export type NoteType = 'approval' | 'done' | 'failed' | 'paused' | 'reply';
export interface Note { key: string; type: NoteType; title: string; body: string; href: string; at: number; read: boolean }
export interface QuietHours { on: boolean; from: number; to: number }

export const MAX_NOTES = 100;

/** The key makes a repeated event harmless: the same task state or reply is only listed once. */
export function addNote(list: Note[], note: Note): { list: Note[]; added: boolean } {
  if (list.some((n) => n.key === note.key)) return { list, added: false };
  return { list: [note, ...list].sort((a, b) => b.at - a.at).slice(0, MAX_NOTES), added: true };
}

const TASK: Record<string, [NoteType, string]> = {
  awaiting_approval: ['approval', 'A phone task needs your approval'],
  succeeded: ['done', 'Phone task finished'],
  failed: ['failed', 'Phone task failed'],
  timed_out: ['failed', 'Phone task took too long'],
  interrupted: ['failed', 'Phone task was interrupted'],
  unknown: ['paused', 'Phone task: no answer from the phone'],
};

export interface TaskLike { taskId?: unknown; state?: unknown; actionSummary?: unknown; updatedAt?: unknown }

/** Only recent task states are listed, so a first visit does not bring up a pile of old ones. */
export function noteFromTask(t: TaskLike, now: number, maxAgeMs = 24 * 3600_000): Note | null {
  const hit = typeof t.state === 'string' ? TASK[t.state] : undefined;
  if (!hit || typeof t.taskId !== 'string') return null;
  const at = typeof t.updatedAt === 'number' ? t.updatedAt : now;
  if (now - at > maxAgeMs) return null;
  return { key: 'task:' + t.taskId + ':' + t.state, type: hit[0], title: hit[1], body: String(t.actionSummary ?? 'Command').slice(0, 200), href: '/tasks', at, read: false };
}

/** Hours are 0-23 in the device's own time. A range such as 22 to 7 runs over midnight. */
export function isQuiet(q: QuietHours, hour: number): boolean {
  if (!q.on || q.from === q.to) return false;
  return q.from < q.to ? hour >= q.from && hour < q.to : hour >= q.from || hour < q.to;
}
