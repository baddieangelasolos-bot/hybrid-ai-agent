'use client';
import { useCallback, useEffect, useState } from 'react';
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
    <div className='mx-auto w-full max-w-2xl overflow-y-auto p-4'>
      <h1 className='mb-3 text-lg font-semibold'>Phone tasks</h1>
      {problem && <p className='text-sm text-[color:var(--bad)]'>{problem}</p>}
      {!rows && !problem && <p className='text-sm text-[color:var(--muted)]'>Loading…</p>}
      {rows?.length === 0 && <p className='text-sm text-[color:var(--muted)]'>No tasks yet. Ask the Coder agent to run something on your phone.</p>}
      {rows?.map((r) => <PhoneTaskCard key={r.taskId} taskId={r.taskId} command={r.command} summary={r.actionSummary ?? r.summary ?? 'Command'} />)}
    </div>
  );
}
