'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { Icon } from '@/components/Icons';
import { useApp } from '@/components/AppProviders';
import { apiRequest } from '@/lib/api';
import {
  CODING_STATUS_ORDER,
  appendLog,
  createSession,
  deleteSession,
  exportSessionText,
  listSessions,
  loadSession,
  requiresApproval,
  updateSession,
  type CodingSession,
  type CodingStatus,
} from '@/lib/coding';

const STATUS_LABEL: Record<CodingStatus, string> = {
  draft: 'Draft',
  planned: 'Planned',
  in_progress: 'In progress',
  changes_proposed: 'Changes proposed',
  changes_applied: 'Changes applied (not committed)',
  committed: 'Committed',
  pushed: 'Pushed',
  deployed: 'Deployed',
  paused: 'Paused',
  failed: 'Failed',
};

export default function CodingPage() {
  const app = useApp();
  const [sessions, setSessions] = useState<CodingSession[]>([]);
  const [open, setOpen] = useState<CodingSession | null>(null);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('');
  const [plan, setPlan] = useState('');
  const [patch, setPatch] = useState('');
  const [confirming, setConfirming] = useState<{ target: CodingStatus; op: string } | null>(null);
  const [filterText, setFilterText] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRepo, setFilterRepo] = useState('all');

  const refresh = useCallback(async () => {
    setSessions(await listSessions());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openSession = async (id: string) => {
    const s = await loadSession(id);
    if (s) {
      setOpen(s);
      setPlan(s.plan);
      setPatch(s.checkpoints.filter((c) => c.patch).at(-1)?.patch ?? '');
    }
  };

  const create = async () => {
    if (!title.trim() || !goal.trim()) return;
    const s = await createSession({ title, goal, repo: repo || null, branch: branch || null });
    setTitle('');
    setGoal('');
    setRepo('');
    setBranch('');
    await refresh();
    await openSession(s.id);
  };

  const save = async (patchUpdate: Partial<CodingSession>) => {
    if (!open) return;
    const next = await updateSession(open.id, patchUpdate);
    if (next) setOpen(next);
    await refresh();
  };

  const advance = async (target: CodingStatus) => {
    if (!open) return;
    const op = requiresApproval(open.status, target);
    if (op) {
      setConfirming({ target, op: op === 'push_protected' ? 'Push to a protected branch' : op === 'deploy' ? 'Deploy to production' : op });
      return;
    }
    await applyTransition(target);
  };

  const applyTransition = async (target: CodingStatus) => {
    if (!open) return;
    setConfirming(null);
    const next = await updateSession(open.id, { status: target });
    if (next) {
      await appendLog(open.id, 'Status changed to ' + STATUS_LABEL[target]);
      setOpen({ ...(next), logs: [...next.logs, { at: Date.now(), message: 'Status changed to ' + STATUS_LABEL[target] }] });
    }
    await refresh();
  };

  const recordApproval = async (approved: boolean) => {
    if (!open || !confirming) return;
    if (!approved) {
      app.notify('Blocked: this operation needs your explicit approval. Nothing was pushed or deployed.');
      setConfirming(null);
      return;
    }
    const kind: 'push_protected' | 'deploy' = confirming.target === 'deployed' ? 'deploy' : 'push_protected';
    const next = await updateSession(open.id, { approvals: [...open.approvals, { at: Date.now(), kind, decision: 'approved' }] });
    if (next) setOpen(next);
    if (kind === 'push_protected') {
      const v = await apiRequest<{ verified?: boolean; sha?: string }>('/api/coding/verify', { method: 'POST', body: { provider: 'github', repo: open.repo, branch: open.branch, baseCommit: open.baseCommit } });
      if (v.ok && v.data?.verified) {
        await appendLog(open.id, 'Push verified from GitHub API: head ' + (v.data.sha ?? '').slice(0, 10));
        await applyTransition('pushed');
      } else {
        app.notify(v.ok ? 'GitHub does not show a new head for ' + (open.repo ?? 'the repo') + '@' + (open.branch ?? '?') + ' yet. Status stays at Committed until the push is real.' : 'Push could not be verified (' + v.message + '). Status stays at Committed.');
        setConfirming(null);
      }
      return;
    }
    const d = await apiRequest<{ verified?: boolean; deployment?: { state?: string; created?: number; url?: string } }>('/api/coding/verify', { method: 'POST', body: { provider: 'vercel' } });
    if (d.ok && d.data?.verified) {
      await appendLog(open.id, 'Deploy verified from Vercel API: ' + (d.data.deployment?.url ?? '') + ' is READY.');
      await applyTransition('deployed');
    } else {
      app.notify(d.ok ? 'No READY deployment found yet. Status stays at Pushed until the deploy is real.' : 'Deploy could not be verified (' + d.message + '). Status stays at Pushed.');
      setConfirming(null);
    }
  };

  const download = () => {
    if (!open) return;
    const blob = new Blob([exportSessionText(open)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = open.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.diff.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const repos = useMemo(() => ['all', ...[...new Set(sessions.map((s) => s.repo).filter((r): r is string => Boolean(r)))]], [sessions]);
  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return sessions.filter((s) => {
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      if (filterRepo !== 'all' && (s.repo ?? '') !== filterRepo) return false;
      if (q && !(s.title.toLowerCase().includes(q) || s.goal.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [sessions, filterText, filterStatus, filterRepo]);

  if (open) {
    return (
      <PageScroll
        title={open.title}
        subtitle={STATUS_LABEL[open.status] + (open.repo ? ' · ' + open.repo + (open.branch ? '@' + open.branch : '') : '')}
        actions={
          <button className='icon-btn' aria-label='Back to sessions' onClick={() => setOpen(null)}>
            <Icon name='left' size={18} />
          </button>
        }
      >
        <section className='card mb-3 p-3.5 text-[13px]'>
          <p className='mb-1 break-words text-[color:var(--muted)]'>{open.goal}</p>
          <p className='text-xs text-[color:var(--muted)]'>Base commit: {open.baseCommit ?? 'not recorded'} · updated {new Date(open.updatedAt).toLocaleString()}</p>
          <div className='mt-2 flex flex-wrap gap-1'>
            {CODING_STATUS_ORDER.map((s) => (
              <span key={s} className='chip' style={s === open.status ? { color: 'var(--accent)', borderColor: 'var(--accent)' } : undefined}>{STATUS_LABEL[s]}</span>
            ))}
          </div>
        </section>

        <section className='card mb-3 p-3.5'>
          <h2 className='mb-2 text-[15px] font-semibold'>Plan</h2>
          <textarea className='field min-h-20' value={plan} placeholder='Numbered steps, affected files, risks...' onChange={(e) => setPlan(e.target.value)} onBlur={() => void save({ plan })} />
          <div className='mt-2 flex flex-wrap gap-1.5'>
            {(['planned', 'in_progress', 'changes_proposed', 'changes_applied'] as CodingStatus[]).map((s) => (
              <button key={s} className='ghost-btn !px-2.5 !py-1 text-xs' onClick={() => void advance(s)}>{STATUS_LABEL[s]}</button>
            ))}
            {open.status === 'changes_applied' && <button className='ghost-btn !px-2.5 !py-1 text-xs' onClick={() => void advance('committed')}>Mark committed</button>}
            {open.status === 'committed' && <button className='ghost-btn !px-2.5 !py-1 text-xs' onClick={() => void advance('pushed')}>Mark pushed (needs approval)</button>}
            {open.status === 'pushed' && <button className='ghost-btn !px-2.5 !py-1 text-xs' onClick={() => void advance('deployed')}>Mark deployed (needs approval)</button>}
          </div>
        </section>

        <section className='card mb-3 p-3.5'>
          <h2 className='mb-2 text-[15px] font-semibold'>Patch / diff</h2>
          <textarea className='field min-h-32 font-mono text-xs' value={patch} placeholder={'--- a/file.ts\n+++ b/file.ts\n@@ ...'} onChange={(e) => setPatch(e.target.value)} />
          <div className='mt-2 flex gap-2'>
            <button className='ghost-btn !px-3 !py-1.5 text-xs' onClick={() => void save({ checkpoints: [...open.checkpoints, { at: Date.now(), label: 'Manual checkpoint', patch }], filesChanged: parsePatchFiles(patch, open.filesChanged) })}>Save checkpoint</button>
            <button className='ghost-btn !px-3 !py-1.5 text-xs' onClick={download}><Icon name='download' size={13} /> Export</button>
          </div>
        </section>

        <section className='card mb-3 p-3.5'>
          <h2 className='mb-2 text-[15px] font-semibold'>Session log</h2>
          <div className='max-h-56 space-y-1 overflow-auto text-xs text-[color:var(--muted)]'>
            {[...open.logs].reverse().map((l, i) => (
              <p key={i} className='break-words'><span className='font-mono opacity-70'>{new Date(l.at).toLocaleTimeString()}</span> {l.message}</p>
            ))}
          </div>
          {open.approvals.length > 0 && (
            <div className='mt-2 border-t pt-2 text-xs' style={{ borderColor: 'var(--surface-2)' }}>
              {open.approvals.map((a, i) => (
                <p key={i} className='text-[color:var(--muted)]'>{new Date(a.at).toLocaleString()}: {a.kind} {a.decision}</p>
              ))}
            </div>
          )}
        </section>

        {confirming && (
          <div className='card mb-3 p-3.5' style={{ borderColor: 'var(--warn)' }}>
            <p className='mb-2 text-[13px] font-medium'>Approval needed: {confirming.op}. This is a protected operation.</p>
            <div className='flex gap-2'>
              <button className='ghost-btn flex-1 !py-2 text-xs' onClick={() => void recordApproval(false)}>Deny</button>
              <button className='flex-1 rounded-lg bg-[var(--accent)] py-2 text-xs font-medium text-white' onClick={() => void recordApproval(true)}>Approve</button>
            </div>
          </div>
        )}

        <button className='ghost-btn w-full !py-2 text-xs' style={{ color: 'var(--bad)' }} onClick={() => {
          void deleteSession(open.id).then(() => {
            setOpen(null);
            return refresh();
          });
        }}>
          Delete this session
        </button>
      </PageScroll>
    );
  }

  return (
    <PageScroll title='Coding Sessions' subtitle={sessions.length === 0 ? 'Persistent workspaces for coding work' : filtered.length + ' of ' + sessions.length + ' session(s)'}>
      <section className='card mb-4 p-3.5'>
        <h2 className='mb-2 text-[15px] font-semibold'>New session</h2>
        <input className='field mb-2' placeholder='Session title' value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        <textarea className='field mb-2 min-h-16' placeholder='Goal: what should change and why' value={goal} maxLength={4000} onChange={(e) => setGoal(e.target.value)} />
        <div className='mb-2 flex gap-2'>
          <input className='field flex-1' placeholder='owner/repo (optional)' value={repo} onChange={(e) => setRepo(e.target.value)} />
          <input className='field w-32' placeholder='branch (optional)' value={branch} onChange={(e) => setBranch(e.target.value)} />
        </div>
        <button className='rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50' disabled={!title.trim() || !goal.trim()} onClick={() => void create()}>
          Create session
        </button>
      </section>

      {sessions.length === 0 && <div className='card p-6 text-center text-[13px] text-[color:var(--muted)]'>Sessions persist the plan, repository context, changed files, logs, checkpoints and test results, and can be resumed after a refresh or interruption.</div>}

      {sessions.length > 0 && (
        <div className='card mb-4 flex flex-wrap gap-2 p-3'>
          <input className='field min-w-40 flex-1' placeholder='Search title or goal' value={filterText} onChange={(e) => setFilterText(e.target.value)} />
          <select className='field w-40' value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} aria-label='Filter by status'>
            <option value='all'>All statuses</option>
            {CODING_STATUS_ORDER.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
            <option value='paused'>Paused</option>
            <option value='failed'>Failed</option>
          </select>
          <select className='field w-40' value={filterRepo} onChange={(e) => setFilterRepo(e.target.value)} aria-label='Filter by repository'>
            {repos.map((r) => (
              <option key={r} value={r}>{r === 'all' ? 'All repos' : r}</option>
            ))}
          </select>
        </div>
      )}

      <ul className='space-y-2'>
        {filtered.map((s) => (
          <li key={s.id}>
            <button className='card flex w-full items-center gap-3 p-3.5 text-left' onClick={() => void openSession(s.id)}>
              <span className='grid h-9 w-9 flex-none place-items-center rounded-xl text-white' style={{ background: 'var(--accent)' }}>
                <Icon name='folder' size={17} />
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block truncate text-[15px] font-medium'>{s.title}</span>
                <span className='block truncate text-xs text-[color:var(--muted)]'>{STATUS_LABEL[s.status]} · {s.repo ?? 'no repo'} · {new Date(s.updatedAt).toLocaleDateString()}</span>
              </span>
              <Icon name='right' size={16} />
            </button>
          </li>
        ))}
      </ul>
    </PageScroll>
  );
}

function parsePatchFiles(patch: string, existing: string[]): string[] {
  const out = new Set(existing);
  for (const m of patch.matchAll(/^\+\+\+ b\/(\S+)$/gm)) out.add(m[1]);
  return [...out];
}
