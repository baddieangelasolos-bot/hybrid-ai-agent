'use client';

import React from 'react';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Icon, type IconName } from '@/components/Icons';
import { createPortal } from 'react-dom';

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
  actions: BrowserAction[];
  results?: any;
  createdAt: number;
  updatedAt: number;
}

interface BrowserAction {
  id: string;
  type: 'navigate' | 'read' | 'extract' | 'click' | 'fill' | 'wait' | 'screenshot' | 'approve';
  target?: string;
  value?: string;
  status: 'pending' | 'completed' | 'failed' | 'waiting_approval';
  result?: string;
  timestamp: number;
}

interface BrowserSessionSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDetail: (sessionId: string) => void;
}

export function BrowserSessionSidebar({ isOpen, onClose, onOpenDetail }: BrowserSessionSidebarProps) {
  const [sessions, setSessions] = useState<BrowserSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    active: true,
    approval: true,
    all: true,
  });
  const fetchSessionsRef = useRef<(() => Promise<void>) | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/browser-agent?userId=me', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Failed to load browser sessions');
      const data = await res.json();
      setSessions(data.sessions ?? []);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  fetchSessionsRef.current = fetchSessions;

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(fetchSessions, 10000);
    return () => clearInterval(interval);
  }, [fetchSessions]);

  const handleAction = async (sessionId: string, action: string) => {
    try {
      const res = await fetch(`/api/browser-agent/${sessionId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [action]: true }),
      });
      if (res.ok) await fetchSessions();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  };

  const activeSessions = sessions.filter((s) => ['navigating', 'running', 'pending'].includes(s.status));
  const approvalSessions = sessions.filter((s) => s.status === 'waiting_approval');
  const otherSessions = sessions.filter((s) => !['navigating', 'running', 'pending', 'waiting_approval'].includes(s.status));

  if (!isOpen) return null;

  const renderContent = () => {
    if (loading) {
      return (
        <div className='flex flex-col items-center justify-center py-12'>
          <div className='h-6 w-6 rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--accent)] animate-spin mb-2' />
          <p className='text-xs text-[color:var(--muted)]'>Loading browser sessions...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className='flex flex-col items-center justify-center py-12 text-center'>
          <span style={{ color: 'var(--bad)' }}><Icon name='alert' size={24} className='mb-2' /></span>
          <p className='text-xs text-[color:var(--muted)] mb-2'>{error}</p>
          <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={fetchSessions}>Retry</button>
        </div>
      );
    }

    return (
      <div>
        {/* Summary Cards */}
        <div className='grid grid-cols-3 gap-2 mb-3'>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Active</div>
            <div className='text-[20px] font-bold'>{activeSessions.length}</div>
          </div>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Awaiting</div>
            <div className='text-[20px] font-bold' style={{ color: 'var(--warn)' }}>{approvalSessions.length}</div>
          </div>
          <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3'>
            <div className='text-[10px] text-[color:var(--muted)] uppercase tracking-wider mb-0.5'>Done</div>
            <div className='text-[20px] font-bold' style={{ color: 'var(--good)' }}>{sessions.filter((s) => s.status === 'completed').length}</div>
          </div>
        </div>

        {/* Active Sessions */}
        {activeSessions.length > 0 && (
          <SessionGroup
            title='Active Sessions'
            icon={'play' as IconName}
            sessions={activeSessions}
            expanded={expandedGroups.active}
            onToggle={() => setExpandedGroups({ ...expandedGroups, active: !expandedGroups.active })}
            onAction={handleAction}
            onOpenDetail={onOpenDetail}
          />
        )}

        {/* Waiting for Approval */}
        {approvalSessions.length > 0 && (
          <SessionGroup
            title='Waiting for Approval'
            icon={'lock' as IconName}
            sessions={approvalSessions}
            expanded={expandedGroups.approval}
            onToggle={() => setExpandedGroups({ ...expandedGroups, approval: !expandedGroups.approval })}
            onAction={handleAction}
            onOpenDetail={onOpenDetail}
          />
        )}

        {/* All Other Sessions */}
        <SessionGroup
          title='Recent Sessions'
          icon={'history' as IconName}
          sessions={otherSessions.slice(0, 20)}
          expanded={expandedGroups.all}
          onToggle={() => setExpandedGroups({ ...expandedGroups, all: !expandedGroups.all })}
          onAction={handleAction}
          onOpenDetail={onOpenDetail}
        />

        {sessions.length === 0 && (
          <div className='px-3 py-8 text-center text-xs text-[color:var(--muted)]'>
            No browser sessions yet. Sessions appear here when browser tasks start.
          </div>
        )}
      </div>
    );
  };

  return createPortal(
    <div className='fixed inset-0 z-[60]' role='dialog' aria-modal='true' aria-label='Browser Sessions'>
      <div className='backdrop-in absolute inset-0 bg-black/30' onClick={onClose} />
      <aside className='drawer-in glass-strong absolute inset-y-0 right-0 flex w-[90%] max-w-[420px] flex-col' style={{ borderRadius: '24px 0 0 24px', boxShadow: 'var(--shadow)' }}>
        <div className='flex items-center justify-between px-4 py-3 border-b border-[color:var(--line)]'>
          <div className='flex items-center gap-2'>
            <span style={{ color: 'var(--accent)' }}><Icon name='globe' size={18} /></span>
            <span className='text-[16px] font-semibold'>Browser Sessions</span>
          </div>
          <button className='icon-btn !h-8 !w-8' aria-label='Close browser sessions' onClick={onClose}>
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

function SessionGroup({
  title,
  icon,
  sessions,
  expanded,
  onToggle,
  onAction,
  onOpenDetail,
}: {
  title: string;
  icon: IconName;
  sessions: BrowserSession[];
  expanded: boolean;
  onToggle: () => void;
  onAction: (id: string, action: string) => void;
  onOpenDetail: (sessionId: string) => void;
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
        <span className='text-xs px-1.5 py-0.5 rounded bg-[color:var(--surface-2)]'>{sessions.length}</span>
        <Icon name={expanded ? 'down' : 'right'} size={12} className='transition-transform' />
      </button>
      {expanded && (
        <div className='space-y-1 mt-1 ml-6'>
          {sessions.map((s) => (
            <SessionRow key={s.id} session={s} onAction={onAction} onOpenDetail={onOpenDetail} />
          ))}
        </div>
      )}
    </div>
  );
}

function SessionRow({
  session,
  onAction,
  onOpenDetail,
}: {
  session: BrowserSession;
  onAction: (id: string, action: string) => void;
  onOpenDetail: (sessionId: string) => void;
}) {
  const key = session.status;
  const cfg = SESSION_STATUS_CONFIG[key] ?? SESSION_STATUS_CONFIG.pending;
  const icon = sessionStatusIconName(key);

  return (
    <div className='flex items-center gap-2 rounded-lg border border-[color:var(--line)] bg-[color:var(--surface)] p-2 group'>
      <button
        className='icon-btn !h-7 !w-7 flex-none rounded-lg transition-colors'
        aria-label='Open session detail'
        onClick={() => onOpenDetail(session.id)}
        style={{ background: 'color-mix(in srgb, ' + sessionStatusColor(key) + ' 12%, transparent)', color: sessionStatusColor(key) }}
      >
        <Icon name={icon} size={12} />
      </button>
      <div className='min-w-0 flex-1'>
        <div className='flex items-center justify-between mb-0.5'>
          <span className='font-medium text-[13px] truncate'>{session.title}</span>
          <span className='text-[10px] font-medium px-1.5 py-0.5 rounded' style={{ background: 'color-mix(in srgb, ' + sessionStatusColor(key) + ' 15%, transparent)', color: sessionStatusColor(key) }}>
            {cfg.label}
          </span>
        </div>
        <div className='text-[11px] text-[color:var(--muted)] truncate'>{session.url}</div>
        {(session.currentAction || session.currentPage) && (
          <div className='text-[11px] text-[color:var(--muted)] truncate mt-0.5'>
            {session.currentPage ? session.currentPage + ' \u2022 ' : ''}{session.currentAction || ''}
          </div>
        )}
        <div className='flex items-center gap-1.5 text-[10px] text-[color:var(--muted)]'>
          <span>{new Date(session.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
      </div>
      <div className='flex-none flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity'>
        {session.status === 'running' && (
          <div>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Pause session' onClick={() => onAction(session.id, 'pause')}><Icon name='stop' size={12} /></button>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Cancel session' onClick={() => onAction(session.id, 'cancel')}><Icon name='x' size={12} /></button>
          </div>
        )}
        {session.status === 'paused' && (
          <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Resume session' onClick={() => onAction(session.id, 'resume')}><Icon name='play' size={12} /></button>
        )}
        {session.status === 'failed' && (
          <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Retry session' onClick={() => onAction(session.id, 'retry')}><Icon name='refresh' size={12} /></button>
        )}
        {(session.status === 'waiting_approval') && (
          <div>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Approve session' onClick={() => onAction(session.id, 'approve')}><span style={{ color: 'var(--good)' }}><Icon name='check' size={12} /></span></button>
            <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Deny session' onClick={() => onAction(session.id, 'deny')}><span style={{ color: 'var(--bad)' }}><Icon name='x' size={12} /></span></button>
          </div>
        )}
        <button className='icon-btn !h-7 !w-7 flex-none rounded-lg' aria-label='Open session detail' onClick={() => onOpenDetail(session.id)}>
          <Icon name='external' size={12} />
        </button>
      </div>
    </div>
  );
}
