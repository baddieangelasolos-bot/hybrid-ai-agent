'use client';

import React from 'react';
import { useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/Icons';

const SESSION_STATUS_CONFIG = {
  pending: { label: 'Pending', icon: 'info' as const, color: 'var(--muted)' },
  navigating: { label: 'Navigating', icon: 'refresh' as const, color: 'var(--accent)' },
  running: { label: 'Running', icon: 'play' as const, color: 'var(--ink)' },
  waiting_approval: { label: 'Waiting Approval', icon: 'lock' as const, color: 'var(--warn)' },
  paused: { label: 'Paused', icon: 'more' as const, color: 'var(--muted)' },
  completed: { label: 'Completed', icon: 'check' as const, color: 'var(--good)' },
  failed: { label: 'Failed', icon: 'alert' as const, color: 'var(--bad)' },
  cancelled: { label: 'Cancelled', icon: 'x' as const, color: 'var(--muted)' },
} as const;

type SessionStatus = keyof typeof SESSION_STATUS_CONFIG;

function sessionStatusColor(key: SessionStatus): string {
  return (SESSION_STATUS_CONFIG as Record<SessionStatus, { color: string }>)[key].color;
}

function sessionStatusIconName(key: SessionStatus): IconName {
  return (SESSION_STATUS_CONFIG as Record<SessionStatus, { icon: IconName }>)[key].icon;
}

interface BrowserSession {
  id: string;
  userId: string;
  taskId?: string;
  title: string;
  url: string;
  status: SessionStatus;
  currentAction?: string;
  currentPage?: string;
  viewport?: { width: number; height: number };
  actions: BrowserAction[];
  results?: any;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  errorCode?: string;
  errorMessage?: string;
  consoleLogs: ConsoleLog[];
  networkRequests: NetworkRequest[];
  screenshots: Screenshot[];
}

interface BrowserAction {
  id: string;
  type: 'navigate' | 'read' | 'extract' | 'click' | 'fill' | 'wait' | 'screenshot' | 'approve';
  target?: string;
  value?: string;
  status: 'pending' | 'completed' | 'failed' | 'waiting_approval';
  result?: string;
  timestamp: number;
  approved?: boolean;
  approvalRequestedAt?: number;
}

interface ConsoleLog {
  id: string;
  sessionId: string;
  level: 'log' | 'warn' | 'error' | 'info' | 'debug';
  message: string;
  timestamp: number;
  source?: string;
}

interface NetworkRequest {
  id: string;
  sessionId: string;
  method: string;
  url: string;
  status?: number;
  statusText?: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  timing: {
    dns?: number;
    connect?: number;
    ssl?: number;
    send?: number;
    wait?: number;
    receive?: number;
  };
  duration?: number;
  resourceType: string;
  timestamp: number;
}

interface Screenshot {
  id: string;
  sessionId: string;
  url: string;
  timestamp: number;
  label?: string;
}

interface BrowserSessionDrawerProps {
  sessionId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onAction: (id: string, action: string) => void;
}

export function BrowserSessionDrawer({ sessionId, isOpen, onClose, onAction }: BrowserSessionDrawerProps) {
  const [session, setSession] = useState<BrowserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'console' | 'network' | 'screenshots' | 'actions'>('overview');
  const [error, setError] = useState<string | null>(null);

  const fetchSession = useCallback(async () => {
    if (!sessionId) return;
    try {
      setLoading(true);
      const [sessionRes, logsRes, networkRes, screenshotsRes] = await Promise.all([
        fetch(`/api/browser-agent/${sessionId}`, { credentials: 'same-origin' }),
        fetch(`/api/browser-agent/${sessionId}/logs`, { credentials: 'same-origin' }),
        fetch(`/api/browser-agent/${sessionId}/network`, { credentials: 'same-origin' }),
        fetch(`/api/browser-agent/${sessionId}/screenshots`, { credentials: 'same-origin' }),
      ]);
      if (!sessionRes.ok) throw new Error('Failed to load session');
      const sessionData = await sessionRes.json();
      const logsData = await logsRes.json();
      const networkData = await networkRes.json();
      const screenshotsData = await screenshotsRes.json();
      setSession({
        ...sessionData.session,
        consoleLogs: logsData.logs ?? [],
        networkRequests: networkData.requests ?? [],
        screenshots: screenshotsData.screenshots ?? [],
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load session details');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    if (isOpen && sessionId) {
      fetchSession();
      const interval = setInterval(fetchSession, 3000);
      return () => clearInterval(interval);
    }
  }, [isOpen, sessionId, fetchSession]);

  const handleAction = async (action: string) => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/browser-agent/${sessionId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [action]: true }),
      });
      if (res.ok) {
        await fetchSession();
        onAction(sessionId, action);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  };

  const handleApproveAction = async (actionId: string, approved: boolean) => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/browser-agent/${sessionId}/actions/${actionId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved }),
      });
      if (res.ok) await fetchSession();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  };

  if (!isOpen || !sessionId) return null;

  const key = session?.status as SessionStatus;
  const cfg = key ? SESSION_STATUS_CONFIG[key] ?? SESSION_STATUS_CONFIG.pending : SESSION_STATUS_CONFIG.pending;

  return createPortal(
    <div className='fixed inset-0 z-[70]' role='dialog' aria-modal='true' aria-label='Browser Session Details'>
      <div className='backdrop-in absolute inset-0 bg-black/50' onClick={onClose} />
      <aside className='drawer-in glass-strong absolute inset-y-0 right-0 flex w-[95%] max-w-[580px] flex-col' style={{ borderRadius: '24px 0 0 24px', boxShadow: 'var(--shadow)' }}>
        <div className='flex items-center justify-between px-4 py-3 border-b border-[color:var(--line)]'>
          <div className='flex items-center gap-3'>
            <div className='flex-none h-10 w-10 rounded-xl flex items-center justify-center' style={{ background: 'color-mix(in srgb, ' + sessionStatusColor(key) + ' 12%, transparent)', color: sessionStatusColor(key) }}>
              <Icon name={sessionStatusIconName(key)} size={18} />
            </div>
            <div className='min-w-0'>
              <h2 className='text-[16px] font-semibold truncate'>{session?.title || 'Loading...'}</h2>
              <div className='flex items-center gap-2 text-xs text-[color:var(--muted)]'>
                <span className='px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + sessionStatusColor(key) + ' 15%, transparent)', color: sessionStatusColor(key) }}>
                  {cfg.label}
                </span>
                <span>\u2022</span>
                <span>{new Date(session?.createdAt || 0).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
          <button className='icon-btn !h-8 !w-8' aria-label='Close' onClick={onClose}>
            <Icon name='x' size={20} />
          </button>
        </div>

        <div className='flex border-b border-[color:var(--line)] overflow-x-auto'>
          {(['overview', 'console', 'network', 'screenshots', 'actions'] as const).map((tab) => (
            <button
              key={tab}
              className={'flex-none px-3 py-2 text-[13px] font-medium transition-colors border-b-2 whitespace-nowrap ' + (activeTab === tab ? 'border-[color:var(--accent)] text-[color:var(--accent)]' : 'border-transparent text-[color:var(--muted)] hover:text-[color:var(--ink)]')}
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
              <p className='text-xs text-[color:var(--muted)]'>Loading session details...</p>
            </div>
          )}

          {error && !loading && (
            <div className='flex flex-col items-center justify-center py-12 text-center'>
              <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={24} className='mb-2' /></span>
              <p className='text-xs text-[color:var(--muted)] mb-2'>{error}</p>
              <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={fetchSession}>Retry</button>
            </div>
          )}

          {!loading && !error && session && (
            <React.Fragment>
              {activeTab === 'overview' && <OverviewTab session={session} />}
              {activeTab === 'console' && <ConsoleTab logs={session.consoleLogs} />}
              {activeTab === 'network' && <NetworkTab requests={session.networkRequests} />}
              {activeTab === 'screenshots' && <ScreenshotsTab screenshots={session.screenshots} />}
              {activeTab === 'actions' && <ActionsTab actions={session.actions} onApprove={handleApproveAction} />}
            </React.Fragment>
          )}
        </div>

        {session && !loading && (
          <div className='flex items-center gap-2 px-4 py-3 border-t border-[color:var(--line)] bg-[color:var(--surface)]'>
            {session.status === 'running' && (
              <React.Fragment>
                <button className='ghost-btn flex-1 rounded-lg py-2 text-xs' onClick={() => handleAction('pause')}>
                  <Icon name='stop' size={14} className='mr-1' /> Pause
                </button>
                <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'color-mix(in srgb, var(--bad) 18%, transparent)', color: 'var(--bad)' }} onClick={() => handleAction('cancel')}>
                  <Icon name='x' size={14} className='mr-1' /> Cancel
                </button>
              </React.Fragment>
            )}
            {session.status === 'paused' && (
              <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent-2))', color: '#fff' }} onClick={() => handleAction('resume')}>
                <Icon name='play' size={14} className='mr-1' /> Resume
              </button>
            )}
            {session.status === 'failed' && (
              <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent-2))', color: '#fff' }} onClick={() => handleAction('retry')}>
                <Icon name='refresh' size={14} className='mr-1' /> Retry
              </button>
            )}
            {session.status === 'waiting_approval' && (
              <React.Fragment>
                <button className='flex-1 rounded-lg py-2 text-xs font-medium' style={{ background: 'color-mix(in srgb, var(--good) 18%, transparent)', color: 'var(--good)' }} onClick={() => handleAction('approve')}>
                  <Icon name='check' size={14} className='mr-1' /> Approve
                </button>
                <button className='ghost-btn flex-1 rounded-lg py-2 text-xs' onClick={() => handleAction('deny')}>
                  <Icon name='x' size={14} className='mr-1' /> Deny
                </button>
              </React.Fragment>
            )}
            {['completed', 'cancelled'].includes(session.status) && (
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

function OverviewTab({ session }: { session: BrowserSession }) {
  const key = session.status as SessionStatus;
  const cfg = SESSION_STATUS_CONFIG[key] ?? SESSION_STATUS_CONFIG.pending;

  return (
    <div className='space-y-4'>
      <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
        <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Session Info</div>
        <div className='grid grid-cols-2 gap-3'>
          <InfoCard label='Session ID' value={session.id} copyable />
          <InfoCard label='Task ID' value={session.taskId || '\u2014'} />
          <InfoCard label='User' value={session.userId} />
          <InfoCard label='Status' value={<span className='px-1.5 py-0.5 rounded text-xs font-medium' style={{ background: 'color-mix(in srgb, ' + sessionStatusColor(key) + ' 15%, transparent)', color: sessionStatusColor(key) }}>{cfg.label}</span>} />
          <InfoCard label='Current URL' value={<a href={session.url} target='_blank' rel='noopener noreferrer' className='truncate block text-[color:var(--accent)] hover:underline'>{session.url}</a>} colspan />
          {session.currentPage && <InfoCard label='Current Page' value={session.currentPage} colspan />}
          {session.viewport && <InfoCard label='Viewport' value={`${session.viewport.width}x${session.viewport.height}`} />}
          {session.currentAction && <InfoCard label='Current Action' value={session.currentAction} colspan />}
          {session.startedAt && <InfoCard label='Started' value={new Date(session.startedAt).toLocaleString()} />}
          {session.completedAt && <InfoCard label='Completed' value={new Date(session.completedAt).toLocaleString()} />}
          <InfoCard label='Last Updated' value={new Date(session.updatedAt).toLocaleString()} colspan />
        </div>
      </div>

      {session.results && (
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Results</div>
          <pre className='text-[11px] font-mono text-[color:var(--ink)] overflow-auto max-h-60'>{JSON.stringify(session.results, null, 2)}</pre>
        </div>
      )}

      {session.errorMessage && (
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--bad)/5] p-4' style={{ borderColor: 'var(--bad)' }}>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-2'>Error</div>
          <div className='flex items-center gap-2'>
            <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={14} /></span>
            <div>
              {session.errorCode && <div className='text-[12px] font-mono text-[color:var(--bad)]'>{session.errorCode}</div>}
              <p className='text-[13px] text-[color:var(--bad)]'>{session.errorMessage}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ConsoleTab({ logs }: { logs: ConsoleLog[] }) {
  const LEVEL_CONFIG: Record<ConsoleLog['level'], { icon: IconName; color: string }> = {
    log: { icon: 'file', color: 'var(--ink)' },
    info: { icon: 'info', color: 'var(--accent)' },
    warn: { icon: 'alert', color: 'var(--warn)' },
    error: { icon: 'alert', color: 'var(--bad)' },
    debug: { icon: 'terminal', color: 'var(--muted)' },
  };

  if (logs.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='terminal' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No console logs yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-2 max-h-[500px]'>
      {logs.map((log) => {
        const cfg = LEVEL_CONFIG[log.level];
        return (
          <div key={log.id} className='flex items-start gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='flex-none h-6 w-6 rounded flex items-center justify-center flex-shrink-0' style={{ background: 'var(--surface-2)', color: cfg.color }}>
              <Icon name={cfg.icon} size={11} />
            </div>
            <div className='min-w-0 flex-1'>
              <div className='flex items-center justify-between mb-0.5'>
                <span className='text-xs font-medium uppercase tracking-wider' style={{ color: cfg.color }}>{log.level.toUpperCase()}</span>
                <span className='text-[10px] text-[color:var(--muted)]'>{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <p className='text-[13px] text-[color:var(--ink)] font-mono'>{log.message}</p>
              {log.source && (
                <div className='mt-1 text-[10px] text-[color:var(--muted)]'>{log.source}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function NetworkTab({ requests }: { requests: NetworkRequest[] }) {
  if (requests.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='globe' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No network requests yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-2'>
      {requests.map((req) => {
        const statusColor = req.status ? (req.status >= 400 ? 'var(--bad)' : req.status >= 300 ? 'var(--warn)' : 'var(--good)') : 'var(--muted)';
        return (
          <div key={req.id} className='flex items-start gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='flex-none h-6 w-6 rounded flex items-center justify-center flex-shrink-0' style={{ background: 'var(--surface-2)' }}>
              <Icon name='globe' size={11} />
            </div>
            <div className='min-w-0 flex-1'>
              <div className='flex items-center justify-between mb-0.5'>
                <span className='text-xs font-medium uppercase tracking-wider' style={{ color: statusColor }}>{req.method}</span>
                <span className='text-[10px] text-[color:var(--muted)]'>{new Date(req.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <p className='text-[13px] text-[color:var(--ink)] truncate font-mono'>{req.url}</p>
              <div className='flex items-center gap-2 mt-1 text-[11px] text-[color:var(--muted)]'>
                {req.status && (
                  <span className='px-1.5 py-0.5 rounded text-xs font-mono' style={{ background: `color-mix(in srgb, ${statusColor} 15%, transparent)`, color: statusColor }}>
                    {req.status} {req.statusText || ''}
                  </span>
                )}
                <span>{req.resourceType}</span>
                {req.duration && <span>{req.duration}ms</span>}
              </div>
              <details className='mt-2'>
                <summary className='text-[10px] text-[color:var(--muted)] cursor-pointer'>Headers & Timing</summary>
                <div className='mt-1 text-[10px] font-mono text-[color:var(--muted)] overflow-auto space-y-1'>
                  <div><strong>Request:</strong> {JSON.stringify(req.requestHeaders, null, 2)}</div>
                  <div><strong>Response:</strong> {JSON.stringify(req.responseHeaders, null, 2)}</div>
                  <div><strong>Timing:</strong> {JSON.stringify(req.timing, null, 2)}</div>
                </div>
              </details>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ScreenshotsTab({ screenshots }: { screenshots: Screenshot[] }) {
  if (screenshots.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='image' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No screenshots captured yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-3'>
      {screenshots.map((shot) => (
        <div key={shot.id} className='rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] overflow-hidden'>
          <div className='px-3 py-2 border-b border-[color:var(--line)] flex items-center justify-between'>
            <span className='text-[12px] font-medium truncate'>{shot.label || 'Screenshot'}</span>
            <span className='text-[10px] text-[color:var(--muted)]'>{new Date(shot.timestamp).toLocaleString()}</span>
          </div>
          <div className='p-3'>
            <img src={shot.url} alt={shot.label || 'Screenshot'} className='max-w-full h-auto rounded border border-[color:var(--line)]' />
          </div>
        </div>
      ))}
    </div>
  );
}

function ActionsTab({ actions, onApprove }: { actions: BrowserAction[]; onApprove: (actionId: string, approved: boolean) => void }) {
  const ACTION_TYPE_CONFIG: Record<BrowserAction['type'], { icon: IconName; color: string }> = {
    navigate: { icon: 'globe', color: 'var(--accent)' },
    read: { icon: 'file', color: 'var(--ink)' },
    extract: { icon: 'download', color: 'var(--good)' },
    click: { icon: 'pen', color: 'var(--warn)' },
    fill: { icon: 'pen', color: 'var(--accent-2)' },
    wait: { icon: 'more', color: 'var(--muted)' },
    screenshot: { icon: 'image', color: 'var(--good)' },
    approve: { icon: 'lock', color: 'var(--warn)' },
  };

  if (actions.length === 0) {
    return (
      <div className='flex flex-col items-center justify-center py-12 text-center'>
        <span style={{ color: 'var(--muted)' }}><Icon name='activity' size={24} className='mb-2' /></span>
        <p className='text-xs text-[color:var(--muted)]'>No actions recorded yet.</p>
      </div>
    );
  }

  return (
    <div className='space-y-2 max-h-[500px]'>
      {actions.map((action) => {
        const cfg = ACTION_TYPE_CONFIG[action.type];
        const statusColor = action.status === 'completed' ? 'var(--good)' : action.status === 'failed' ? 'var(--bad)' : action.status === 'waiting_approval' ? 'var(--warn)' : 'var(--muted)';
        return (
          <div key={action.id} className='flex items-start gap-3 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='flex-none h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0' style={{ background: 'color-mix(in srgb, ' + cfg.color + ' 12%, transparent)', color: cfg.color }}>
              <Icon name={cfg.icon} size={14} />
            </div>
            <div className='min-w-0 flex-1'>
              <div className='flex items-center justify-between mb-0.5'>
                <span className='text-xs font-medium uppercase tracking-wider' style={{ color: cfg.color }}>{action.type.toUpperCase()}</span>
                <span className='text-[10px] text-[color:var(--muted)]'>{new Date(action.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <p className='text-[13px] text-[color:var(--ink)]'>{action.target || ''}{action.value ? ' \u2022 ' + action.value : ''}</p>
              <div className='flex items-center gap-2 mt-1'>
                <span className='text-[10px] font-medium px-1.5 py-0.5 rounded' style={{ background: `color-mix(in srgb, ${statusColor} 15%, transparent)`, color: statusColor }}>
                  {action.status.replace('_', ' ').toUpperCase()}
                </span>
                {action.result && (
                  <span className='text-[10px] text-[color:var(--muted)] font-mono truncate max-w-[200px]'>{action.result}</span>
                )}
              </div>
              {action.status === 'waiting_approval' && (
                <div className='flex gap-2 mt-2'>
                  <button className='flex-1 rounded-lg py-1.5 text-xs font-medium' style={{ background: 'color-mix(in srgb, var(--good) 18%, transparent)', color: 'var(--good)' }} onClick={() => onApprove(action.id, true)}>
                    <Icon name='check' size={12} className='mr-1' /> Approve
                  </button>
                  <button className='ghost-btn flex-1 rounded-lg py-1.5 text-xs' onClick={() => onApprove(action.id, false)}>
                    <Icon name='x' size={12} className='mr-1' /> Deny
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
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
