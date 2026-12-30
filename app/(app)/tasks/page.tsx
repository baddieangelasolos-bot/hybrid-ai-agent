'use client';
import { useCallback, useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { PhoneTaskCard } from '@/components/PhoneTaskCard';

interface Row { taskId: string; command: string; actionSummary?: string; summary?: string }

export default function TasksPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState('');
  const load = useCallback(async () => {
    const j = await fetch('/api/runner/tasks').then((r) => r.json()).catch(() => null);
    if (j?.ok) { setRows(j.tasks); setProblem(''); } else setProblem(j?.message ?? 'Could not load tasks. Check your connection.');
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);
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
      {rows?.map((r) => <PhoneTaskCard key={r.taskId} taskId={r.taskId} command={r.command} summary={r.actionSummary ?? r.summary ?? 'Command'} />)}
    </PageScroll>
  );
}
