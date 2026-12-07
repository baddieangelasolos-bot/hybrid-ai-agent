'use client';

import React from 'react';
import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/Icons';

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

interface TaskEvent {
  id: string;
  taskId: string;
  type: 'status_change' | 'progress' | 'log' | 'checkpoint' | 'approval' | 'error' | 'heartbeat' | 'lease';
  message: string;
  data?: Record<string, unknown>;
  timestamp: number;
}

interface TaskArtifact {
  id: string;
  taskId: string;
  name: string;
  type: 'text' | 'code' | 'image' | 'file' | 'patch' | 'diff';
  content?: string;
  url?: string;
  size?: number;
  createdAt: number;
  metadata: Record<string, unknown>;
}

interface TaskDetail {
  id: string;
  title: string;
  status: StatusKey;
  progressPercent?: number;
  currentPhase?: string;
  currentStep?: string;
  updatedAt: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  errorCode?: string;
  errorMessage?: string;
  description?: string;
  resultSummary?: string;
  resultArtifactIds?: string[];
  checkpointData?: Record<string, unknown>;
  metadata: Record<string, unknown>;
  type: string;
  userId: string;
  requiresApproval: boolean;
  approved: boolean;
  retryCount: number;
  maxRetries: number;
}

interface TaskDetailDrawerProps {
  taskId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onAction: (id: string, action: string) => void;
}

export function TaskDetailDrawer({ taskId, isOpen, onClose, onAction }: TaskDetailDrawerProps) {
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [artifacts, setArtifacts] = useState<TaskArtifact[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'logs' | 'artifacts'>('overview');
  const [error, setError] = useState<string | null>(null);

  const fetchTask = useCallback(async () => {
    if (!taskId) return;
    try {
      setLoading(true);
      const [taskRes, eventsRes, artifactsRes] = await Promise.all([
        fetch(`/api/tasks/${taskId}`, { credentials: 'same-origin' }),
        fetch(`/api/tasks/${taskId}/events`, { credentials: 'same-origin' }),
        fetch(`/api/tasks/${taskId}/artifacts`, { credentials: 'same-origin' }),
      ]);
      if (!taskRes.ok) throw new Error('Failed to load task');
      const taskData = await taskRes.json();
      setTask(taskData.task);
      const eventsData = await eventsRes.json();
      setEvents((eventsData.events ?? []).sort((a: TaskEvent, b: TaskEvent) => a.timestamp - b.timestamp));
      const artifactsData = await artifactsRes.json();
      setArtifacts(artifactsData.artifacts ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load task details');
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (isOpen && taskId) {
      fetchTask();
      const interval = setInterval(fetchTask, 5000);
      return () => clearInterval(interval);
    }
  }, [isOpen, taskId, fetchTask]);

  const handleAction = async (action: string) => {
    if (!taskId) return;
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [action]: true }),
      });
      if (res.ok) {
        await fetchTask();
        onAction(taskId, action);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  };

  if (!isOpen || !taskId) return null;

  const key = task?.status as StatusKey;
  const cfg = key ? STATUS_CONFIG[key] ?? STATUS_CONFIG.queued : STATUS_CONFIG.queued;

  return createPortal(
    <div className='fixed inset-0 z-[70]' role='dialog' aria-modal='true' aria-label='Task Details'>
      <div className='backdrop-in absolute inset-0 bg-black/50' onClick={onClose} />
      <aside className='drawer-in glass-strong absolute inset-y-0 right-0 flex w-[95%] max-w-[520px] flex-col' style={{ borderRadius: '24px 0 0 24px', boxShadow: 'var(--shadow)' }}>
        <div className='flex items-center justify-between px-4 py-3 border-b border-[color:var(--line)]'>
          <div className='flex items-center gap-3'>
            <div className='flex-none h-10 w-10 rounded-xl flex items-center justify-center' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 12%, transparent)', color: statusColor(key) }}>
              <Icon name={statusIconName(key)} size={18} />
            </div>
            <div className='min-w-0'>
              <h2 className='text-[16px] font-semibold truncate'>{task?.title || 'Loading...'}</h2>
              <div className='flex items-center gap-2 text-xs text-[color:var(--muted)]'>
                <span className='px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 15%, transparent)', color: statusColor(key) }}>
                  {cfg.label}
                </span>
                <span>\u2022</span>
                <span>{new Date(task?.createdAt || 0).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
          <button className='icon-btn !h-8 !w-8' aria-label='Close' onClick={onClose}>
            <Icon name='x' size={20} />
          </button>
        </div>

        <div className='flex border-b border-[color:var(--line)]'>
          {(['overview', 'logs', 'artifacts'] as const).map((tab) => (
            <button
              key={tab}
              className={'flex-1 px-3 py-2 text-[13px] font-medium transition-colors border-b-2 ' + (activeTab === tab ? 'border-[color:var(--accent)] text-[color:var(--accent)]' : 'border-transparent text-[color:var(--muted)] hover:text-[color:var(--ink)]')}
              onClick={() => setActiveTab(tab)}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        <div className='flex-1 overflow-y-auto p-4'>
          {loading && (
            <div className='flex flex-col items-center justify-center py-12'>
              <div className='h-6 w-6 rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--accent)] animate-spin mb-2' />
              <p className='text-xs text-[color:var(--muted)]'>Loading task details...</p>
            </div>
          )}

          {error && !loading && (
            <div className='flex flex-col items-center justify-center py-12 text-center'>
              <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={24} className='mb-2' /></span>
              <p className='text-xs text-[color:var(--muted)] mb-2'>{error}</p>
              <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={fetchTask}>Retry</button>
            </div>
          )}

          {!loading && !error && task && (
            <React.Fragment>
              {activeTab === 'overview' && <OverviewTab task={task} />}
              {activeTab === 'logs' && <LogsTab events={events} />}
              {activeTab === 'artifacts' && <ArtifactsTab artifacts={artifacts} />}
            </React.Fragment>
          )}
        </div>

        {task && !loading && (
          <div className='flex items-center gap-2 px-4 py-3 border-t border-[color:var(--line)] bg-[color:var(--surface)]'>
            {task.status === 'running' && (
              <React.Fragment>
                <button className='ghost-btn flex-1 rounded-lg py-2 text-xs' onClick={() => handleAction('pause')}>
                  <Icon name='stop' size={14} className='mr-1' /> Pause
                </button>
                <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'color-mix(in srgb, var(--bad) 18%, transparent)', color: 'var(--bad)' }} onClick={() => handleAction('cancel')}>
                  <Icon name='x' size={14} className='mr-1' /> Cancel
                </button>
              </React.Fragment>
            )}
            {task.status === 'paused' && (
              <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent-2))', color: '#fff' }} onClick={() => handleAction('resume')}>
                <Icon name='play' size={14} className='mr-1' /> Resume
              </button>
            )}
            {task.status === 'failed' && (
              <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent-2))', color: '#fff' }} onClick={() => handleAction('retry')}>
                <Icon name='refresh' size={14} className='mr-1' /> Retry
              </button>
            )}
            {(task.status === 'waiting_approval' || task.requiresApproval) && (
              <React.Fragment>
                <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'color-mix(in srgb, var(--good) 18%, transparent)', color: 'var(--good)' }} onClick={() => handleAction('approve')}>
                  <Icon name='check' size={14} className='mr-1' /> Approve
                </button>
                <button className='ghost-btn flex-1 rounded-lg py-2 text-xs' onClick={() => handleAction('deny')}>
                  <Icon name='x' size={14} className='mr-1' /> Deny
                </button>
              </React.Fragment>
            )}
            {['completed', 'cancelled', 'interrupted'].includes(task.status) && (
              <button className='ghost-btn flex-1 rounded-lg py-2 text-xs' onClick={onClose}>
                <Icon name='x' size={14} className='mr-1' /> Close
              </button>
            )}
          </div>
        )}
      </aside>
    </div>,
    document.body,
  );
}

function OverviewTab({ task }: { task: TaskDetail }) {
  const key = task.status as StatusKey;
  const cfg = STATUS_CONFIG[key] ?? STATUS_CONFIG.queued;

  return (
    <div className='space-y-4'>
      <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
        <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Description</div>
        <p className='text-[14px] text-[color:var(--ink)]'>{task.description || 'No description provided.'}</p>
      </div>

      <div className='grid grid-cols-2 gap-3'>
        <InfoCard label='Task ID' value={task.id} copyable />
        <InfoCard label='Type' value={task.type} />
        <InfoCard label='User' value={task.userId} />
        <InfoCard label='Status' value={<span className='px-1.5 py-0.5 rounded text-xs font-medium' style={{ background: 'color-mix(in srgb, ' + statusColor(key) + ' 15%, transparent)', color: statusColor(key) }}>{cfg.label}</span>} />
        <InfoCard label='Progress' value={task.progressPercent ? task.progressPercent + '%' : '\u2014'} />
        <InfoCard label='Retries' value={task.retryCount + ' / ' + task.maxRetries} />
        {task.currentPhase && <InfoCard label='Current Phase' value={task.currentPhase + (task.currentStep ? ' \u2022 ' + task.currentStep : '')} colspan />}
        {task.startedAt && <InfoCard label='Started' value={new Date(task.startedAt).toLocaleString()} />}
        {task.completedAt && <InfoCard label='Completed' value={new Date(task.completedAt).toLocaleString()} />}
        {task.updatedAt && <InfoCard label='Last Updated' value={new Date(task.updatedAt).toLocaleString()} colspan />}
      </div>

      {task.resultSummary && (
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Result Summary</div>
          <p className='text-[14px] text-[color:var(--ink)]'>{task.resultSummary}</p>
        </div>
      )}

      {task.errorMessage && (
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--bad)/5] p-4' style={{ borderColor: 'var(--bad)' }}>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Error</div>
          <div className='flex items-center gap-2'>
            <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={14} /></span>
            <div>
              {task.errorCode && <div className='text-[12px] font-mono text-[color:var(--bad)]'>{task.errorCode}</div>}
              <p className='text-[13px] text-[color:var(--bad)]'>{task.errorMessage}</p>
            </div>
          </div>
        </div>
      )}

      {task.checkpointData && Object.keys(task.checkpointData).length > 0 && (
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Checkpoint Data</div>
          <pre className='text-[11px] font-mono text-[color:var(--ink)] overflow-auto max-h-40'>{JSON.stringify(task.checkpointData, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

function LogsTab({ events }: { events: TaskEvent[] }) {
  const EVENT_ICONS: Record<TaskEvent['type'], IconName> = {
    status_change: 'branch',
    progress: 'refresh',
    log: 'file',
    checkpoint: 'download',
    approval: 'lock',
    error: 'alert',
    heartbeat: 'speaker',
    lease: 'key',
  };

  if (events.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='file' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No events recorded yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-2 max-h-[500px]'>
      {events.map((e) => (
        <div key={e.id} className='flex items-start gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
          <div className='flex-none h-6 w-6 rounded flex items-center justify-center flex-shrink-0' style={{ background: 'var(--surface-2)' }}>
            <Icon name={EVENT_ICONS[e.type] ?? 'circle'} size={11} />
          </div>
          <div className='min-w-0 flex-1'>
            <div className='flex items-center justify-between mb-0.5'>
              <span className='text-xs font-medium uppercase tracking-wider' style={{ color: 'var(--muted)' }}>{e.type.replace('_', ' ')}</span>
              <span className='text-[10px] text-[color:var(--muted)]'>{new Date(e.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            </div>
            <p className='text-[13px] text-[color:var(--ink)]'>{e.message}</p>
            {e.data && Object.keys(e.data).length > 0 && (
              <details className='mt-1'>
                <summary className='text-[10px] text-[color:var(--muted)] cursor-pointer'>View data</summary>
                <pre className='mt-1 text-[10px] font-mono text-[color:var(--muted)] overflow-auto'>{JSON.stringify(e.data, null, 2)}</pre>
              </details>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ArtifactsTab({ artifacts }: { artifacts: TaskArtifact[] }) {
  const TYPE_ICONS: Record<TaskArtifact['type'], IconName> = {
    text: 'file',
    code: 'code',
    image: 'image',
    file: 'file',
    patch: 'code',
    diff: 'code',
  };

  const TYPE_COLORS: Record<TaskArtifact['type'], string> = {
    text: 'var(--muted)',
    code: 'var(--accent)',
    image: 'var(--good)',
    file: 'var(--warn)',
    patch: 'var(--bad)',
    diff: 'var(--accent-2)',
  };

  if (artifacts.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='file' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No artifacts yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-2'>
      {artifacts.map((a) => (
        <div key={a.id} className='flex items-center gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
          <div className='flex-none h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0' style={{ background: 'color-mix(in srgb, ' + TYPE_COLORS[a.type] + ' 12%, transparent)', color: TYPE_COLORS[a.type] }}>
            <Icon name={TYPE_ICONS[a.type] ?? 'file'} size={16} />
          </div>
          <div className='min-w-0 flex-1'>
            <div className='flex items-center justify-between mb-0.5'>
              <span className='font-medium text-[13px] truncate'>{a.name}</span>
              <span className='text-[10px] font-medium px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + TYPE_COLORS[a.type] + ' 15%, transparent)', color: TYPE_COLORS[a.type] }}>
                {a.type}
              </span>
            </div>
            <div className='flex items-center gap-2 text-[11px] text-[color:var(--muted)]'>
              <span>{a.size ? (a.size / 1024).toFixed(1) + ' KB' : '\u2014'}</span>
              <span>\u2022</span>
              <span>{new Date(a.createdAt).toLocaleString()}</span>
            </div>
            {a.content && a.type === 'text' && (
              <details className='mt-1'>
                <summary className='text-[10px] text-[color:var(--muted)] cursor-pointer'>View content</summary>
                <pre className='mt-1 text-[11px] font-mono text-[color:var(--ink)] overflow-auto max-h-40 p-2 bg-[color:var(--surface-2)] rounded'>{a.content}</pre>
              </details>
            )}
            {a.url && (
              <a href={a.url} target='_blank' rel='noopener noreferrer' className='mt-1 inline-flex items-center gap-1 text-[12px]' style={{ color: 'var(--accent)' }}>
                <Icon name='external' size={11} /> Open
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function InfoCard({ label, value, copyable, colspan }: { label: string; value: React.ReactNode; copyable?: boolean; colspan?: boolean }) {
  return (
    <div className={'rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3 ' + (colspan ? 'col-span-2' : '')}>
      <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-1'>{label}</div>
      <div className='flex items-center justify-between'>
        <div className='text-[13px] font-mono text-[color:var(--ink)] break-all'>{typeof value === 'string' ? value : value}</div>
        {copyable && (
          <button className='icon-btn !h-6 !w-6 ml-2' aria-label='Copy ID'>
            <Icon name='copy' size={12} />
          </button>
        )}
      </div>
    </div>
  );
}