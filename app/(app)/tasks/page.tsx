'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useChatActions } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { PhoneTaskCard } from '@/components/PhoneTaskCard';

interface Row { taskId: string; state?: string; command: string; actionSummary?: string; summary?: string; conversationId?: string; cwd?: string; executionMode?: string; commandClasses?: string[] }

// Dismissing only hides a finished task on this device; the server keeps the record.
const HIDDEN = 'edith-hidden-tasks';
// Only states where the command certainly is not running any more.
const RETRY = ['failed', 'cancelled', 'timed_out', 'expired', 'interrupted'];
const FINISHED = ['succeeded', 'failed', 'cancelled', 'timed_out', 'expired', 'denied', 'interrupted'];

export default function TasksPage() {
  const router = useRouter();
  const actions = useChatActions();
  const [retrying, setRetrying] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState('');
  const [hidden, setHidden] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(HIDDEN) ?? '[]'); if (Array.isArray(v)) setHidden(v); } catch { /* storage blocked: nothing is hidden */ }
  }, []);
  const dismiss = (id: string) => {
    const next = [...hidden.filter((x) => x !== id), id].slice(-200);
    setHidden(next);
    try { localStorage.setItem(HIDDEN, JSON.stringify(next)); } catch { /* hidden until reload */ }
  };
  const dismissed = rows?.filter((r) => hidden.includes(r.taskId)).length ?? 0;
  const load = useCallback(async () => {
    const j = await fetch('/api/runner/tasks').then((r) => r.json()).catch(() => null);
    if (j?.ok) { setRows(j.tasks); setProblem(''); } else setProblem(j?.message ?? 'Could not load tasks. Check your connection.');
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);
  // A retry is a new task: it waits for approval like the first one.
  const retry = async (r: Row) => {
    setRetrying(r.taskId);
    const body = { command: r.command, cwd: r.cwd, conversationId: r.conversationId, actionSummary: r.actionSummary, commandClasses: r.commandClasses, executionMode: r.executionMode, idempotencyKey: 'retry-' + r.taskId };
    const j = await fetch('/api/runner/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => null);
    await load();
    if (!j?.ok) setProblem(j?.message ?? 'Could not retry. Check your connection.');
    setRetrying('');
  };
  return (
    <PageScroll title='Phone tasks' subtitle='Commands EDITH asks to run on your phone'>
      {problem && <p className='text-sm text-[color:var(--bad)]'>{problem}</p>}
      {!rows && !problem && <p className='text-sm text-[color:var(--muted)]'>Loading…</p>}
      {rows?.length === 0 && (
        <section className='card p-3.5 text-[13.5px]'>
          <p>Nothing here yet. EDITH can run a command on your own phone, and it waits on this page for your approval first.</p>
          <p className='mt-2 text-[color:var(--muted)]'>It only works after a one-time setup: a small program (the runner) running in Termux on the phone. Without that, you can ignore this page.</p>
          <a className='chip mt-3 inline-block' href='https://github.com/baddieangelasolos-bot/hybrid-ai-agent/blob/main/runner/README.md' target='_blank' rel='noreferrer'>Setup steps</a>
        </section>
      )}
      {rows?.filter((r) => showAll || !hidden.includes(r.taskId)).map((r) => (
        <div key={r.taskId}>
          <PhoneTaskCard taskId={r.taskId} command={r.command} summary={r.actionSummary ?? r.summary ?? 'Command'} />
          {RETRY.includes(r.state ?? '') && <button type='button' className='chip mr-2' disabled={retrying === r.taskId} onClick={() => void retry(r)}>Retry</button>}
          {r.conversationId && <button type='button' className='chip mr-2' onClick={() => { void actions.openThread(r.conversationId!); router.push('/'); }}>Open chat</button>}
          {FINISHED.includes(r.state ?? '') && !hidden.includes(r.taskId) && <button type='button' className='chip' onClick={() => dismiss(r.taskId)}>Dismiss</button>}
        </div>
      ))}
      {dismissed > 0 && <button type='button' className='chip mt-3' onClick={() => setShowAll(!showAll)}>{showAll ? 'Hide dismissed' : `Show dismissed (${dismissed})`}</button>}
    </PageScroll>
  );
}
