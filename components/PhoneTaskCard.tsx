'use client';
import { useCallback, useEffect, useState } from 'react';

interface Task { state: string; result?: { exitCode?: number | null; stdoutTail?: string; stderrTail?: string } | null; errorCode?: string | null }
const DONE = ['succeeded', 'failed', 'cancelled', 'timed_out', 'expired', 'denied'];

export function PhoneTaskCard({ taskId, command, summary }: { taskId: string; command: string; summary: string }) {
  const [task, setTask] = useState<Task | null>(null);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState('');
  const load = useCallback(async () => {
    const j = await fetch('/api/runner/tasks/' + taskId).then((r) => r.json()).catch(() => null);
    if (j?.task) setTask(j.task);
  }, [taskId]);
  const state = task?.state ?? 'loading';
  useEffect(() => {
    void load();
    if (DONE.includes(state)) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [load, state]);
  const act = async (path: string, body?: unknown) => {
    setNote('');
    const j = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then((r) => r.json()).catch(() => null);
    if (!j?.ok) setNote(j?.message ?? 'No answer. Check the state before trying again.');
    await load();
  };
  const out = [task?.result?.stdoutTail, task?.result?.stderrTail].filter(Boolean).join('\n');
  return (
    <div className='card my-2 p-3' aria-label='Phone task'>
      <div className='mb-1 flex justify-between text-xs text-[color:var(--muted)]'><span>PHONE TASK</span><span>{state.replace(/_/g, ' ')}</span></div>
      <p className='text-sm'>{summary}</p>
      <pre className='my-2 overflow-x-auto text-xs'>{command}</pre>
      {state === 'awaiting_approval' && (
        <div className='flex gap-2'>
          <button type='button' className='chip' onClick={() => act('/api/runner/approvals/' + taskId, { decision: 'approve' })}>Approve</button>
          <button type='button' className='chip' onClick={() => act('/api/runner/approvals/' + taskId, { decision: 'deny' })}>Deny</button>
        </div>
      )}
      {['dispatched', 'running'].includes(state) && <button type='button' className='chip' onClick={() => act('/api/runner/tasks/' + taskId + '/cancel')}>Cancel</button>}
      {['dispatched', 'running'].includes(state) && <p className='mt-2 text-xs text-[color:var(--muted)]'>You can close the app. The result will be on the Phone tasks page.</p>}
      {out && <pre className='mt-2 max-h-48 overflow-auto text-xs'>{out}</pre>}
      {out && <button type='button' className='chip mt-1' onClick={async () => { const ok = await navigator.clipboard?.writeText(out).then(() => true, () => false); setCopied(ok ? 'Copied' : 'Could not copy'); }}>{copied || 'Copy result'}</button>}
      {state === 'awaiting_approval' && note && (
        <div className='mt-2 text-xs'>
          <p>Waiting for your terminal. On your phone, open Termux and run <code>edith cli</code>.</p>
          <button type='button' className='chip mt-1' onClick={async () => { const d = await fetch('/api/runner/device').then((r) => r.json()).catch(() => null); setNote(d?.online ? 'Phone is connected. Tap Approve again.' : (d?.message ?? 'Still not connected.')); }}>Check connection</button>
        </div>
      )}
      {note && <p className='mt-1 text-xs text-[color:var(--bad)]'>{note}</p>}
    </div>
  );
}
