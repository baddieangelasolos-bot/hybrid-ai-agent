'use client';

import React from 'react';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Icon, type IconName } from '@/components/Icons';
import { createPortal } from 'react-dom';

// Status configuration - using only valid IconName values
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

interface Task {
  id: string;
  title: string;
  status: StatusKey;
  progressPercent?: number;
  currentPhase?: string;
  currentStep?: string;
  updatedAt: number;
  errorMessage?: string;
  requiresApproval?: boolean;
  userId: string;
}

interface TaskbarSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDetail: (taskId: string) => void;
}

export function TaskbarSidebar({ isOpen, onClose, onOpenDetail }: TaskbarSidebarProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    active: true,
    approval: true,
    all: true,
  });
  const fetchTasksRef = useRef<(() => Promise<void>) | null>(null);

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

  fetchTasksRef.current = fetchTasks;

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

  const byStatus = (status: string) => tasks.filter((t) => t.status === status);
  const activeTasks = tasks.filter((t) => ['running', 'queued', 'planning', 'retrying'].includes(t.status));
  const approvalTasks = tasks.filter((t) => t.status === 'waiting_approval');
  const otherTasks = tasks.filter((t) => !['running', 'queued', 'planning', 'retrying', 'waiting_approval'].includes(t.status));

  if (!isOpen) return null;

  const renderContent = () => {
    if (loading) {
      return (
        <div className='flex flex-col items-center justify-center py-12'>
          <div className='h-6 w-6 rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--accent)] animate-spin mb-2' />
          <p className='text-xs text-[color:var(--muted)]'>Loading tasks...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className='flex flex-col items-center justify-center py-12 text-center'>
          <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={24} className='mb-2' /></span>
          <p className='text-xs text-[color:var(--muted)] mb-2'>{error}</p>
          <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={fetchTasks}>Retry</button>
        </div>
      );
    }

    return (
      <div>
        {/* Summary Cards */}
        <div className='grid grid-cols-3 gap-2 mb-3'>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Active</div>
            <div className='text-[20px] font-bold'>{activeTasks.length}</div>
          </div>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Awaiting</div>
            <div className='text-[20px] font-bold' style={{ color: 'var(--warn)' }}>{approvalTasks.length}</div>
          </div>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Done</div>
            <div className='text-[20px] font-bold' style={{ color: 'var(--good)' }}>{byStatus('completed').length}</div>
          </div>
        </div>

        {/* Active Tasks */}
        {activeTasks.length > 0 && (
          <TaskGroup
            title='Active Tasks'
            icon={'play' as IconName}
            tasks={activeTasks}
            expanded={expandedGroups.active}
            onToggle={() => setExpandedGroups({ ...expandedGroups, active: !expandedGroups.active })}
            onAction={handleAction}
            onOpenDetail={onOpenDetail}
          />
        )}

        {/* Waiting for Approval */}
        {approvalTasks.length > 0 && (
          <TaskGroup
            title='Waiting for Approval'
            icon={'lock' as IconName}
            tasks={approvalTasks}
            expanded={expandedGroups.approval}
            onToggle={() => setExpandedGroups({ ...expandedGroups, approval: !expandedGroups.approval })}
            onAction={handleAction}
            onOpenDetail={onOpenDetail}
          />
        )}

        {/* All Other Tasks */}
        <TaskGroup
          title='Recent Tasks'
          icon={'history' as IconName}
          tasks={otherTasks.slice(0, 20)}
          expanded={expandedGroups.all}
          onToggle={() => setExpandedGroups({ ...expandedGroups, all: !expandedGroups.all })}
          onAction={handleAction}
          onOpenDetail={onOpenDetail}
        />

        {tasks.length === 0 && (
          <div className='px-3 py-8 text-center text-xs text-[color:var(--muted)]'>
            No tasks yet. Tasks appear here when EDITH starts background work.
          </div>
        )}
      </div>
    );
  };

  return createPortal(
    <div className='fixed inset-0 z-[60]' role='dialog' aria-modal='true' aria-label='Taskbar'>
      <div className='backdrop-in absolute inset-0 bg-black/30' onClick={onClose} />
      <aside className='drawer-in glass-strong absolute inset-y-0 right-0 flex w-[90%] max-w-[420px] flex-col' style={{ borderRadius: '24px 0 0 24px', boxShadow: 'var(--shadow)' }}>
        <div className='flex items-center justify-between px-4 py-3 border-b border-[color:var(--line)]'>
          <div className='flex items-center gap-2'>
            <span style={{ color: 'var(--accent)' }}><Icon name='activity' size={18} /></span>
            <span className='text-[16px] font-semibold'>Taskbar</span>
          </div>
          <button className='icon-btn !h-8 !w-8' aria-label='Close taskbar' onClick={onClose}>
            <Icon name='x' size={18} />
          </button>
        </div>
        
        <div className='scroll-thin flex-1 overflow-y-auto p-3'>
          {renderContent()}
        </div>

        <div className='px-3 pb-3 pt-2 border-t border-[color:var(--line)]'>
          <p className='text-center text-[11px] text-[color:var(--muted)]'>Auto-refreshes every 10s</p>
        </div>
      </aside>
    </div>,
    document.body,
  );
}

function TaskGroup({
  title,
  icon,
  tasks,
  expanded,
  onToggle,
  onAction,
  onOpenDetail,
}: {
  title: string;
  icon: IconName;
  tasks: Task[];
  expanded: boolean;
  onToggle: () => void;
  onAction: (id: string, action: string) => void;
  onOpenDetail: (taskId: string) => void;
}) {
  return (
    <div className='mb-3'>
      <button
        className='flex w-full items-center gap-2 px-2 py-2 text-left text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)] hover:text-[color:var(--ink)] rounded-lg'
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <span style={{ color: 'var(--accent)' }}><Icon name={icon} size={12} /></span>
        <span className='flex-1'>{title}</span>
        <span className='text-xs px-1.5 py-0.5 rounded bg-[color:var(--surface-2)]'>{tasks.length}</span>
        <Icon name={expanded ? 'down' : 'right'} size={12} className='transition-transform' />
      </button>
      {expanded && (
        <div className='space-y-1 mt-1 ml-6'>
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} onAction={onAction} onOpenDetail={onOpenDetail} />
          ))}
        </div>
      )}
    </div>
  );
}

function TaskRow({
  task,
  onAction,
  onOpenDetail,
}: {
  task: Task;
  onAction: (id: string, action: string) => void;
  onOpenDetail: (taskId: string) => void;
}) {
  const key = task.status;
  const cfg = STATUS_CONFIG[key] ?? STATUS_CONFIG.queued;
  const progress = task.progressPercent ?? 0;
  const icon = statusIconName(key);

  return (
    <div className='flex items-center gap-2 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-2 group'>
      <button
        className='icon-btn !h-7 !w-7 flex-none rounded-lg transition-colors'
        aria-label='Open task detail'
        onClick={() => onOpenDetail(task.id)}
        style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 12%, transparent)', color: statusColor(key) }}
      >
        <Icon name={icon} size={12} />
      </button>
      <div className='min-w-0 flex-1'>
        <div className='flex items-center justify-between mb-0.5'>
          <span className='font-medium text-[13px] truncate'>{task.title}</span>
          <span className='text-[10px] font-medium px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 15%, transparent)', color: statusColor(key) }}>
            {cfg.label}
          </span>
        </div>
        {(task.currentPhase || progress > 0) && (
          <div className='text-[11px] text-[color:var(--muted)] truncate'>
            {task.currentPhase || ''}{task.currentStep ? ' \u2022 ' + task.currentStep : ''}
            {progress > 0 && (task.currentPhase || task.currentStep ? ' \u2022 ' : '') + progress + '%'}
          </div>
        )}
        <div className='flex items-center gap-1.5 text-[10px] text-[color:var(--muted)]'>
          <span>{new Date(task.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          {task.errorMessage && <span className='ml-1' style={{ color: 'var(--bad)' }}>\u2022 {task.errorMessage}</span>}
        </div>
        {progress > 0 && (
          <div className='h-1 w-full rounded bg-[color:var(--line)] overflow-hidden mt-1'>
            <div className='h-full' style={{ background: statusColor(key), width: progress + '%' }} />
          </div>
        )}
      </div>
      <div className='flex-none flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity'>
        {task.status === 'running' && (
          <div>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Pause task' onClick={() => onAction(task.id, 'pause')}><Icon name='stop' size={12} /></button>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Cancel task' onClick={() => onAction(task.id, 'cancel')}><Icon name='x' size={12} /></button>
          </div>
        )}
        {task.status === 'paused' && (
          <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Resume task' onClick={() => onAction(task.id, 'resume')}><Icon name='play' size={12} /></button>
        )}
        {task.status === 'failed' && (
          <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Retry task' onClick={() => onAction(task.id, 'retry')}><Icon name='refresh' size={12} /></button>
        )}
        {(task.status === 'waiting_approval' || task.requiresApproval) && (
          <div>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Approve task' onClick={() => onAction(task.id, 'approve')}><span style={{ color: 'var(--good)' }}><Icon name='check' size={12} /></span></button>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Deny task' onClick={() => onAction(task.id, 'deny')}><span style={{ color: 'var(--bad)' }}><Icon name='x' size={12} /></span></button>
          </div>
        )}
        <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Open task detail' onClick={() => onOpenDetail(task.id)}>
          <Icon name='external' size={12} />
        </button>
      </div>
    </div>
  );
}