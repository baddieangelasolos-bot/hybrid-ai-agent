'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { Icon } from '@/components/Icons';
import { useApp } from '@/components/AppProviders';
import {
  ACTIVE_TASK_STATUSES,
  addNotification,
  createTask,
  fetchTasks,
  loadNotifications,
  markNotificationsRead,
  notificationsForTransition,
  restoreIfEmpty,
  runWorkerTick,
  taskAction,
  type NotificationItem,
} from '@/lib/tasks-client';
import { statusLabel } from '@/lib/tasks/policies';
import type { TaskRecord, TaskStatus } from '@/lib/tasks/types';

const STATUS_COLOR: Record<TaskStatus, string> = {
  queued: 'var(--muted)',
  planning: 'var(--accent)',
  running: 'var(--accent)',
  waiting_approval: 'var(--warn)',
  paused: 'var(--muted)',
  retrying: 'var(--warn)',
  completed: 'var(--ok, #22c55e)',
  failed: 'var(--bad)',
  cancelled: 'var(--muted)',
};

const GROUPS: { key: string; label: string; statuses: TaskStatus[] }[] = [
  { key: 'attention', label: 'Needs attention', statuses: ['waiting_approval', 'failed'] },
  { key: 'active', label: 'Active', statuses: ['planning', 'running', 'retrying', 'queued'] },
  { key: 'paused', label: 'Paused', statuses: ['paused'] },
  { key: 'done', label: 'Completed', statuses: ['completed', 'cancelled'] },
];

const TASK_TYPES: { key: string; label: string; placeholder: string }[] = [
  { key: 'research', label: 'Research', placeholder: 'Research question or topic' },
  { key: 'web-monitor', label: 'Web monitor', placeholder: 'URL to watch, e.g. https://example.com/pricing' },
  { key: 'coding', label: 'Coding', placeholder: 'Describe the coding task; pushes require your approval' },
  { key: 'browser', label: 'Browser read', placeholder: 'URL to read, e.g. https://example.com' },
];

function timeAgo(ts: number | null): string {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.round(s / 60) + 'm ago';
  return Math.round(s / 3600) + 'h ago';
}

export default function TasksPage() {
  const app = useApp();
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [taskType, setTaskType] = useState('research');
  const [showArchived, setShowArchived] = useState(false);
  const prevRef = useRef<Map<string, TaskRecord>>(new Map());
  const firstLoad = useRef(true);

  function merge(next: TaskRecord[]) {
    for (const t of next) {
      const n = notificationsForTransition(prevRef.current.get(t.id), t);
      if (n) void addNotification(n).then(setNotifications);
    }
    prevRef.current = new Map(next.map((t) => [t.id, t]));
    setTasks(next);
  }

  const refresh = useCallback(async () => {
    const r = await fetchTasks(showArchived);
    if (r.error) {
      setError(r.error);
      return;
    }
    setError(null);
    if (firstLoad.current) {
      firstLoad.current = false;
      const restored = await restoreIfEmpty(r.tasks);
      if (restored > 0) {
        const again = await fetchTasks(showArchived);
        if (!again.error) {
          merge(again.tasks);
          return;
        }
      }
    }
    merge(r.tasks);
  }, [showArchived]);

  useEffect(() => {
    void loadNotifications().then(setNotifications);
    void refresh();
  }, [refresh]);

  const hasActive = tasks.some((t) => ACTIVE_TASK_STATUSES.includes(t.status) || t.status === 'waiting_approval');
  useEffect(() => {
    if (!hasActive) return;
    const iv = setInterval(() => {
      void runWorkerTick().then(() => refresh());
    }, 15000);
    return () => clearInterval(iv);
  }, [hasActive, refresh]);

  const act = async (id: string, action: string) => {
    setBusy(true);
    const r = await taskAction(id, action);
    setBusy(false);
    if (!r.ok && r.message) app.notify(r.message);
    await refresh();
  };

  const submit = async () => {
    if (!title.trim() || !query.trim()) return;
    setBusy(true);
    const r = await createTask({ type: taskType, title: title.trim(), request: query.trim(), idempotencyKey: taskType + ':' + query.trim().toLowerCase().slice(0, 120) });
    setBusy(false);
    if (!r.ok) return app.notify(r.message ?? 'Could not create the task.');
    if (r.duplicate) app.notify('An identical task already exists.');
    setTitle('');
    setQuery('');
    const tick = await runWorkerTick();
    if (!tick.ok && tick.message) app.notify('Worker: ' + tick.message);
    await refresh();
  };

  const grouped = useMemo(() => {
    const live = tasks.filter((t) => t.archivedAt === null);
    return GROUPS.map((g) => ({ ...g, items: live.filter((t) => g.statuses.includes(t.status)) })).filter((g) => g.items.length > 0);
  }, [tasks]);

  const archived = useMemo(() => tasks.filter((t) => t.archivedAt !== null), [tasks]);

  const unread = notifications.filter((n) => !n.read).length;

  return (
    <PageScroll title='Taskbar' subtitle={tasks.length === 0 ? 'Long-running tasks live here' : tasks.length + ' task(s), ' + tasks.filter((t) => ACTIVE_TASK_STATUSES.includes(t.status)).length + ' active'}>
      {error && (
        <div className='card mb-3 flex items-center gap-2 p-3 text-[13px]' style={{ color: 'var(--bad)' }}>
          <Icon name='alert' size={16} /> {error}
        </div>
      )}

      <section className='card mb-4 p-3.5'>
        <h2 className='mb-1 text-[15px] font-semibold'>New task</h2>
        <p className='mb-2.5 text-xs text-[color:var(--muted)]'>Runs in the background with checkpoints and retries. Uses free search and reader providers only.</p>
        <div className='mb-2 flex flex-wrap gap-1.5'>
          {TASK_TYPES.map((t) => (
            <button key={t.key} className='ghost-btn !px-2.5 !py-1 text-xs' style={taskType === t.key ? { color: 'var(--accent)', borderColor: 'var(--accent)' } : undefined} onClick={() => setTaskType(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <input className='field mb-2' placeholder='Task title (e.g. Compare free model quotas)' value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        <div className='flex gap-2'>
          <input className='field flex-1' placeholder={TASK_TYPES.find((t) => t.key === taskType)?.placeholder ?? 'Task request'} value={query} maxLength={300} onChange={(e) => setQuery(e.target.value)} />
          <button className='rounded-xl bg-[var(--accent)] px-4 text-sm font-medium text-white disabled:opacity-50' disabled={busy || !title.trim() || !query.trim()} onClick={() => void submit()}>
            Start
          </button>
        </div>
      </section>

      <section className='mb-4'>
        <div className='mb-2 flex items-center justify-between'>
          <h2 className='text-[15px] font-semibold'>
            Notifications {unread > 0 && <span className='chip' style={{ color: 'var(--accent)' }}>{unread} new</span>}
          </h2>
          {notifications.length > 0 && (
            <button className='text-xs underline underline-offset-2' style={{ color: 'var(--accent)' }} onClick={() => void markNotificationsRead().then(setNotifications)}>
              Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className='px-1 text-[13px] text-[color:var(--muted)]'>No notifications yet. Task completions, failures and approval requests show up here and survive refreshes.</p>
        ) : (
          <ul className='space-y-1.5'>
            {notifications.slice(0, 12).map((n) => (
              <li key={n.id} className='card flex items-start gap-2.5 p-3 text-[13px]' style={n.read ? { opacity: 0.65 } : undefined}>
                <span className='mt-0.5 flex-none' style={{ color: n.kind === 'task-failed' ? 'var(--bad)' : n.kind === 'task-approval' ? 'var(--warn)' : 'var(--accent)' }}>
                  <Icon name={n.kind === 'task-failed' ? 'alert' : n.kind === 'task-approval' ? 'lock' : n.kind === 'task-completed' ? 'check' : 'info'} size={15} />
                </span>
                <span className='min-w-0'>
                  <span className='block font-medium'>{n.title}</span>
                  <span className='block break-words text-xs text-[color:var(--muted)]'>{n.body.slice(0, 220)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {grouped.length === 0 && !error && (
        <div className='card p-6 text-center text-[13px] text-[color:var(--muted)]'>No tasks yet. Start a research task above; you can pause, resume, retry or cancel it at any time.</div>
      )}

      {grouped.map((g) => (
        <section key={g.key} className='mb-4'>
          <h2 className='mb-2 px-1 text-[15px] font-semibold'>{g.label}</h2>
          <ul className='space-y-2'>
            {g.items.map((t) => (
              <li key={t.id} className='card p-3.5'>
                <div className='flex items-start gap-2.5'>
                  <span className='mt-1 flex-none' style={{ color: STATUS_COLOR[t.status] }}>
                    <Icon name={t.status === 'completed' ? 'check' : t.status === 'failed' ? 'alert' : t.status === 'paused' ? 'pause' : 'clock'} size={16} />
                  </span>
                  <button className='min-w-0 flex-1 text-left' onClick={() => setExpanded(expanded === t.id ? null : t.id)}>
                    <span className='block truncate text-[15px] font-medium'>{t.title}</span>
                    <span className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[color:var(--muted)]'>
                      <span style={{ color: STATUS_COLOR[t.status] }}>{statusLabel(t.status)}</span>
                      {t.progress !== null && <span>{t.progress}%</span>}
                      <span>{t.step}</span>
                      <span>{timeAgo(t.updatedAt)}</span>
                      <span>attempt {t.attempts}/{t.maxAttempts}</span>
                    </span>
                    {t.progress !== null && t.status !== 'completed' && (
                      <span className='mt-1.5 block h-1 w-full overflow-hidden rounded-full' style={{ background: 'var(--surface-2)' }}>
                        <span className='block h-full rounded-full' style={{ width: t.progress + '%', background: 'var(--accent)' }} />
                      </span>
                    )}
                    {t.userMessage && <span className='mt-1 block text-xs' style={{ color: 'var(--bad)' }}>{t.userMessage}</span>}
                  </button>
                  <div className='flex flex-none flex-wrap justify-end gap-1'>
                    {t.status === 'waiting_approval' && (
                      <>
                        <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} onClick={() => void act(t.id, 'approve')}>Approve</button>
                        <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} onClick={() => void act(t.id, 'reject')}>Reject</button>
                      </>
                    )}
                    {(t.status === 'running' || t.status === 'queued' || t.status === 'retrying' || t.status === 'planning') && (
                      <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} aria-label='Pause task' onClick={() => void act(t.id, 'pause')}><Icon name='pause' size={13} /></button>
                    )}
                    {t.status === 'paused' && (
                      <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} aria-label='Resume task' onClick={() => void act(t.id, 'resume')}><Icon name='play' size={13} /></button>
                    )}
                    {t.status === 'failed' && (
                      <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} onClick={() => void act(t.id, 'retry')}>Retry</button>
                    )}
                    {!['completed', 'cancelled', 'failed'].includes(t.status) && (
                      <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} aria-label='Cancel task' onClick={() => void act(t.id, 'cancel')}><Icon name='x' size={13} /></button>
                    )}
                    {['completed', 'cancelled', 'failed'].includes(t.status) && (
                      <button className='ghost-btn !px-2.5 !py-1 text-xs' disabled={busy} aria-label='Dismiss task' title='Dismiss from the list (record is kept)' onClick={() => void act(t.id, 'archive')}><Icon name='x' size={13} /></button>
                    )}
                  </div>
                </div>
                {expanded === t.id && (
                  <div className='mt-3 border-t pt-3 text-xs' style={{ borderColor: 'var(--surface-2)' }}>
                    <p className='mb-2 break-words text-[color:var(--muted)]'>Request: {t.request}</p>
                    {t.resultSummary && (
                      <div className='mb-2'>
                        <div className='mb-1 flex items-center gap-2'>
                          <span className='font-semibold'>Result</span>
                          <button className='underline underline-offset-2' style={{ color: 'var(--accent)' }} onClick={() => void navigator.clipboard.writeText(t.resultSummary ?? '')}>Copy</button>
                        </div>
                        <pre className='max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg p-2' style={{ background: 'var(--surface-2)' }}>{t.resultSummary}</pre>
                      </div>
                    )}
                    {t.checkpoint && Object.keys(t.checkpoint).length > 0 && (
                      <p className='mb-2 text-[color:var(--muted)]'>Checkpoint saved: {Object.keys(t.checkpoint).join(', ')}</p>
                    )}
                    <div className='max-h-56 space-y-1 overflow-auto'>
                      {[...t.events].reverse().map((e) => (
                        <p key={e.id} className='break-words text-[color:var(--muted)]'>
                          <span className='font-mono opacity-70'>{new Date(e.at).toLocaleTimeString()}</span> [{e.kind}] {e.message}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {showArchived && archived.length > 0 && (
        <section className='mb-4'>
          <h2 className='mb-2 px-1 text-[15px] font-semibold'>Archived</h2>
          <ul className='space-y-1.5'>
            {archived.map((t) => (
              <li key={t.id} className='card flex items-center gap-2.5 p-3 text-[13px]' style={{ opacity: 0.7 }}>
                <span className='min-w-0 flex-1 truncate'>{t.title}</span>
                <span className='flex-none text-xs' style={{ color: STATUS_COLOR[t.status] }}>{statusLabel(t.status)}</span>
                <span className='flex-none text-xs text-[color:var(--muted)]'>{timeAgo(t.archivedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button className='ghost-btn mb-3 w-full !py-1.5 text-xs' onClick={() => setShowArchived(!showArchived)}>
        {showArchived ? 'Hide archived' : 'Show archived (' + archived.length + ')'}
      </button>

      <p className='px-1 text-[11px] leading-relaxed text-[color:var(--muted)]'>
        While this page is open it drives the foreground worker every 15 seconds. Free serverless hosting does not guarantee background execution; task state is checkpointed and a snapshot is kept in your storage, so interrupted tasks are recovered and can always be resumed here.
      </p>
    </PageScroll>
  );
}
