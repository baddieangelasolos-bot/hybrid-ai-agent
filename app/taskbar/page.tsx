'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageScroll } from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icons';
import { json } from '@/lib/http';

// Use only IconName-compatible icon names directly as const assertions
const STATUS_CONFIG = {
  queued: { label: 'Queued', icon: 'info' as const, color: 'var(--muted)' },
  planning: { label: 'Planning', icon: 'brain' as const, color: 'var(--accent)' },
  running: { label: 'Running', icon: 'play' as const, color: 'var(--ink)' },
  waiting_approval: { label: 'Waiting Approval', icon: 'lock' as const, color: 'var(--warn)' },
  paused: { label: 'Paused', icon: 'more' as const, color: 'var(--muted)' },
  retrying: { label: 'Retrying', icon: 'refresh' as const, color: 'var(--accent-2)' },
  completed: { label: 'Completed', icon: 'check' as const, color: 'var(--good)' },
  failed: { label: 'Failed', icon: 'alert' as const, color: 'var(--bad)' },
  cancelled: { label: 'Cancelled', icon: 'x' as const, color: 'var(--muted)' },
  interrupted: { label: 'Interrupted', icon: 'alert' as const, color: 'var(--warn)' },
} as const;

type StatusKey = keyof typeof STATUS_CONFIG;

function statusColor(key: StatusKey): string {
  return (STATUS_CONFIG as Record<StatusKey, { color: string }>)[key].color;
}

function statusIconName(key: StatusKey): IconName {
  return (STATUS_CONFIG as Record<StatusKey, { icon: IconName }>)[key].icon;
}

function TaskRow({ task, onAction }: { task: any; onAction: (id: string, action: string) => void }) {
  const key = task.status as StatusKey;
  const cfg = STATUS_CONFIG[key] ?? STATUS_CONFIG.queued;
  const progress = task.progressPercent ?? 0;
  const icon = statusIconName(key);

  return (
    <div className='flex items-center gap-3 rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3 mb-2'>
      <div className='flex-none h-8 w-8 rounded-lg flex items-center justify-center' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 12%, transparent)', color: statusColor(key) }}>
        <Icon name={icon} size={14} />
      </div>
      <div className='min-w-0 flex-1'>
        <div className='flex items-center justify-between mb-0.5'>
          <span className='font-medium text-[14px]'>{task.title}</span>
          <span className='text-xs font-medium px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 15%, transparent)', color: statusColor(key) }}>
            {cfg.label}
          </span>
        </div>
        {task.currentPhase && (
          <div className='text-xs text-[color:var(--muted)] mb-1'>{task.currentPhase}{task.currentStep ? ' \u2022 ' + task.currentStep : ''}</div>
        )}
        {progress > 0 && (
          <div className='h-1.5 w-full rounded-full bg-[color:var(--line)] overflow-hidden mb-1'>
            <div className='h-full' style={{ background: statusColor(key), width: progress + '%' }} />
          </div>
        )}
        <div className='flex items-center gap-2 text-xs text-[color:var(--muted)]'>
          <span>{new Date(task.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          {task.errorMessage && <span className='ml-1' style={{ color: 'var(--bad)' }}>\u2022 {task.errorMessage}</span>}
        </div>
      </div>
      <div className='flex-none flex items-center gap-1'>
        <button
          className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
          aria-label='Open task'
          onClick={() => onAction(task.id, 'open')}
        >
          <Icon name='external' size={14} />
        </button>
        {task.status === 'running' && (
          <>
            <button
              className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
              aria-label='Pause task'
              onClick={() => onAction(task.id, 'pause')}
            >
              <Icon name='stop' size={14} />
            </button>
            <button
              className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
              aria-label='Cancel task'
              onClick={() => onAction(task.id, 'cancel')}
            >
              <Icon name='stop' size={14} />
            </button>
          </>
        )}
        {task.status === 'paused' && (
          <button
            className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
            aria-label='Resume task'
            onClick={() => onAction(task.id, 'resume')}
          >
            <Icon name='play' size={14} />
          </button>
        )}
        {task.status === 'failed' && (
          <button
            className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
            aria-label='Retry task'
            onClick={() => onAction(task.id, 'retry')}
          >
            <Icon name='refresh' size={14} />
          </button>
        )}
        {(task.status === 'waiting_approval' || task.requiresApproval) && (
          <>
            <button
              className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
              aria-label='Approve task'
              onClick={() => onAction(task.id, 'approve')}
            >
              <Icon name='check' size={14} />
            </button>
            <button
              className='icon-btn !h-8 !w-8 flex-none hover:bg-[color:var(--surface-2)]'
              aria-label='Deny task'
              onClick={() => onAction(task.id, 'deny')}
            >
              <Icon name='x' size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function TaskbarPage() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/tasks?userId=me', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Failed to load tasks');
      const data = await res.json();
      setTasks(data.tasks ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
    const interval = setInterval(fetchTasks, 10000);
    return () => clearInterval(interval);
  }, [fetchTasks]);

  const handleAction = async (taskId: string, action: string) => {
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [action]: true }),
      });
      if (res.ok) await fetchTasks();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  };

  if (loading) {
    return (
      <PageScroll title='Taskbar' subtitle='Your tasks at a glance'>
        <div className='flex flex-col items-center justify-center py-20'>
          <div className='h-8 w-8 rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--accent)] animate-spin mb-4' />
          <p className='text-[color:var(--muted)]'>Loading tasks...</p>
        </div>
      </PageScroll>
    );
  }

  if (error) {
    return (
      <PageScroll title='Taskbar' subtitle='Your tasks at a glance'>
        <div className='flex flex-col items-center justify-center py-20 text-center'>
          <Icon name='alert' size={32} className='mb-3' />
          <p className='text-sm text-[color:var(--muted)]'>{error}</p>
          <button className='mt-4 ghost-btn rounded-lg px-4 py-2' onClick={fetchTasks}>Retry</button>
        </div>
      </PageScroll>
    );
  }

  const byStatus = (status: string) => tasks.filter((t) => t.status === status);
  const activeCount = byStatus('running').length + byStatus('queued').length + byStatus('planning').length;
  const pendingApproval = byStatus('waiting_approval').length;

  return (
    <PageScroll title='Taskbar' subtitle='Your tasks at a glance'>
      <div className='grid grid-cols-1 md:grid-cols-3 gap-4 mb-6'>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Active</div>
          <div className='text-[32px] font-bold'>{activeCount}</div>
        </div>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Awaiting Approval</div>
          <div className='text-[32px] font-bold' style={{ color: 'var(--warn)' }}>{pendingApproval}</div>
        </div>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Completed</div>
          <div className='text-[32px] font-bold' style={{ color: 'var(--good)' }}>{byStatus('completed').length}</div>
        </div>
      </div>

      <div className='space-y-2'>
        {activeCount > 0 && (
          <>
            <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>Active Tasks</div>
            {tasks.filter((t) => ['running', 'queued', 'planning', 'retrying'].includes(t.status)).map((t) => (
              <TaskRow key={t.id} task={t} onAction={handleAction} />
            ))}
          </>
        )}
        {pendingApproval > 0 && (
          <>
            <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>Waiting for Approval</div>
            {tasks.filter((t) => t.status === 'waiting_approval').map((t) => (
              <TaskRow key={t.id} task={t} onAction={handleAction} />
            ))}
          </>
        )}
        <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>All Tasks</div>
        {tasks.length === 0 && (
          <div className='px-3 py-8 text-center text-[color:var(--muted)]'>No tasks yet. Tasks appear here when EDITH starts background work.</div>
        )}
        {tasks
          .filter((t) => !['running', 'queued', 'planning', 'retrying', 'waiting_approval'].includes(t.status))
          .map((t) => (
            <TaskRow key={t.id} task={t} onAction={handleAction} />
          ))}
      </div>
    </PageScroll>
  );
}
