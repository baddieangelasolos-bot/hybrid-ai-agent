'use client';

import { useEffect, useState, useCallback } from 'react';
import { PageScroll } from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icons';
import { json } from '@/lib/http';

const STATUS_CONFIG = {
  active: { label: 'Active', icon: 'play' as const, color: 'var(--ink)' },
  paused: { label: 'Paused', icon: 'more' as const, color: 'var(--muted)' },
  completed: { label: 'Completed', icon: 'check' as const, color: 'var(--good)' },
  failed: { label: 'Failed', icon: 'alert' as const, color: 'var(--bad)' },
} as const;

type StatusKey = keyof typeof STATUS_CONFIG;

function statusColor(key: StatusKey): string {
  return (STATUS_CONFIG as Record<StatusKey, { color: string }>)[key].color;
}

function statusIcon(key: StatusKey): IconName {
  return (STATUS_CONFIG as Record<StatusKey, { icon: IconName }>)[key].icon;
}

interface CodingSession {
  id: string;
  title: string;
  description?: string;
  repository?: string;
  branch?: string;
  status: StatusKey;
  progressPercent?: number;
  currentPhase?: string;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  planSummary?: string;
  filesChanged?: string[];
  testResults?: string;
  checkpointData?: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

interface CreateSessionParams {
  title: string;
  description?: string;
  repository?: string;
  branch?: string;
}

export default function CodingSessionsPage() {
  const [sessions, setSessions] = useState<CodingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/tasks?userId=me', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('Failed to load sessions');
      const data = await res.json();
      // Filter tasks that are coding sessions
      const codingTasks = (data.tasks ?? []).filter(
        (t: any) => t.type === 'coding' || t.title.includes('Session')
      );
      setSessions(codingTasks as CodingSession[]);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(fetchSessions, 15000);
    return () => clearInterval(interval);
  }, [fetchSessions]);

  if (loading) {
    return (
      <PageScroll title='Coding Sessions' subtitle='Your coding sessions at a glance'>
        <div className='flex flex-col items-center justify-center py-20'>
          <div className='h-8 w-8 rounded-full border-2 border-[color:var(--line)] border-t-[color:var(--accent)] animate-spin mb-4' />
          <p className='text-[color:var(--muted)]'>Loading sessions...</p>
        </div>
      </PageScroll>
    );
  }

  if (error) {
    return (
      <PageScroll title='Coding Sessions' subtitle='Your coding sessions at a glance'>
        <div className='flex flex-col items-center justify-center py-20 text-center'>
          <Icon name='alert' size={32} className='mb-3' />
          <p className='text-sm text-[color:var(--muted)]'>{error}</p>
          <button className='mt-4 ghost-btn rounded-lg px-4 py-2' onClick={fetchSessions}>Retry</button>
        </div>
      </PageScroll>
    );
  }

  const activeSessions = sessions.filter((s) => s.status === 'active');
  const pausedSessions = sessions.filter((s) => s.status === 'paused');
  const completedSessions = sessions.filter((s) => s.status === 'completed');
  const failedSessions = sessions.filter((s) => s.status === 'failed');

  return (
    <PageScroll title='Coding Sessions' subtitle='Your coding sessions at a glance'>
      <div className='grid grid-cols-1 md:grid-cols-3 gap-4 mb-6'>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Active</div>
          <div className='text-[32px] font-bold'>{activeSessions.length}</div>
        </div>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Paused</div>
          <div className='text-[32px] font-bold' style={{ color: 'var(--muted)' }}>{pausedSessions.length}</div>
        </div>
        <div className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-4'>
          <div className='text-xs text-[color:var(--muted)] uppercase tracking-wider mb-1'>Completed</div>
          <div className='text-[32px] font-bold' style={{ color: 'var(--good)' }}>{completedSessions.length}</div>
        </div>
      </div>

      <div className='space-y-2'>
        {activeSessions.length > 0 && (
          <>
            <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>Active Sessions</div>
            {activeSessions.map((s) => (
              <div key={s.id} className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3 mb-2'>
                <div className='font-medium text-[14px]'>{s.title}</div>
                <div className='text-xs text-[color:var(--muted)]'>Repo: {s.repository || 'None'} | Branch: {s.branch || 'main'}</div>
                <div className='progress-bar' style={{ width: (s.progressPercent ?? 0) + '%' }}></div>
                <div className='text-xs text-[color:var(--muted)] mt-1'>Phase: {s.currentPhase || '—'}</div>
                <div className='mt-2'>
                  <button className='ghost-btn rounded-sm px-2 py-1 text-xs' onClick={() => window.alert('Resume session ' + s.id)}>Resume</button>
                  <button className='ghost-btn rounded-sm px-2 py-1 text-xs ml-2' onClick={() => window.alert('Pause session ' + s.id)}>Pause</button>
                </div>
              </div>
            ))}
          </>
        )}
        {pausedSessions.length > 0 && (
          <>
            <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>Paused Sessions</div>
            {pausedSessions.map((s) => (
              <div key={s.id} className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3 mb-2'>
                <div className='font-medium text-[14px]'>{s.title}</div>
                <div className='text-xs text-[color:var(--muted)]'>Repo: {s.repository || 'None'} | Branch: {s.branch || 'main'}</div>
                <div className='mt-2'>
                  <button className='ghost-btn rounded-sm px-2 py-1 text-xs' onClick={() => window.alert('Resume session ' + s.id)}>Resume</button>
                </div>
              </div>
            ))}
          </>
        )}
        <div className='px-3 mb-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]'>All Sessions</div>
        {sessions.length === 0 && (
          <div className='px-3 py-8 text-center text-[color:var(--muted)]'>
            No coding sessions yet. Start a new session to begin.
          </div>
        )}
        {sessions.map((s) => (
          <div key={s.id} className='rounded-xl border border-[color:var(--line)] bg-[color:var(--surface)] p-3 mb-2'>
            <div className='font-medium text-[14px]'>{s.title}</div>
            <div className='text-xs text-[color:var(--muted)] mt-1'>
              Repository: {s.repository || 'None'} | Branch: {s.branch || 'main'}
            </div>
            <div className='progress-bar' style={{ width: (s.progressPercent ?? 0) + '%' }}></div>
            <div className='text-xs text-[color:var(--muted)] mt-1'>
              Phase: {s.currentPhase || '—'} | Progress: {s.progressPercent ?? 0}%
            </div>
            <div className='mt-2 text-xs text-[color:var(--muted)]'>
              Files changed: {s.filesChanged?.length || 0} | Tests: {s.testResults ? 'seen' : 'none'}
            </div>
            <div className='mt-2'>
              <button className='ghost-btn rounded-sm px-2 py-1 text-xs'>Details</button>
              <button className='ghost-btn rounded-sm px-2 py-1 text-xs ml-2'>Export</button>
            </div>
          </div>
        ))}
      </div>
    </PageScroll>
  );
}
