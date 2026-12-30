'use client';
// Control panel of one coding session (claude/PLAN.md): result, steps and controls in one place.
import { useEffect, useState } from 'react';
import MultiFileWorkspace from './MultiFileWorkspace';
import { PROGRESS, latestFiles, summarize, toPatch, type CodeSession, type Summary, type Workspace } from '@/lib/codesessions';
import { loadThread } from '@/lib/threads';

export function StageBar({ stage }: { stage: Summary['stage'] }) {
  return (
    <div className='flex gap-1' role='img' aria-label={'Stage: ' + stage}>
      {[1, 2, 3].map((n) => <span key={n} className='h-1.5 flex-1 rounded-full' style={{ background: n <= PROGRESS[stage] ? 'var(--accent)' : 'var(--surface-2)' }} />)}
    </div>
  );
}

function savePatch(patch: string) {
  const url = URL.createObjectURL(new Blob([patch], { type: 'text/x-diff' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'session.patch';
  a.click();
  URL.revokeObjectURL(url);
}

export default function SessionPanel({ session, onSend, onChat, onReport, onBack }: { session: CodeSession; onSend: (text: string) => void; onChat: () => void; onReport: (s: Summary) => void; onBack: () => void }) {
  const [data, setData] = useState<{ sum: Summary; work: Workspace | null } | null>(null);
  const [tab, setTab] = useState<'result' | 'steps'>('result');
  const [change, setChange] = useState('');

  useEffect(() => {
    void loadThread(session.id).then((m) => setData({ sum: summarize(m), work: latestFiles(m) }));
  }, [session.id]);

  if (!data) return <p className='text-sm text-[color:var(--muted)]'>Loading…</p>;
  const { sum, work } = data;
  return (
    <div className='text-[13.5px]'>
      <button className='chip mb-2' onClick={onBack}>← All sessions</button>
      <section className='card mb-2 p-3'>
        <p className='mb-2 text-[15px] font-medium'>{session.goal}</p>
        <StageBar stage={sum.stage} />
        <p className='mt-1.5'><strong>{sum.stage}</strong> · {sum.files.length} file(s) · {sum.commits} commit(s)</p>
      </section>
      <section className='card mb-2 flex flex-col gap-2 p-3'>
        <div className='flex flex-wrap gap-2'>
          <button className='chip' onClick={() => onSend('Continue with the next step of this session.')}>Continue</button>
          <button className='chip' onClick={() => onSend('Review the current files for bugs and fix what you find.')}>Review</button>
          <button className='chip' onClick={onChat}>Open chat</button>
          <button className='chip' onClick={() => onReport(sum)}>Report</button>
          {work && !session.repo && <button className='chip' onClick={() => savePatch(toPatch(work.files))}>Patch</button>}
        </div>
        <form className='flex gap-2' onSubmit={(e) => { e.preventDefault(); if (change.trim()) onSend(change.trim()); }}>
          <input className='field min-w-0 flex-1' aria-label='Change something' placeholder='Change something…' value={change} maxLength={500} onChange={(e) => setChange(e.target.value)} />
          <button className='neon-btn flex-none rounded-xl px-4' disabled={!change.trim()}>Send</button>
        </form>
      </section>
      <div className='mb-2 flex gap-2' role='tablist'>
        {(['result', 'steps'] as const).map((t) => (
          <button key={t} role='tab' aria-selected={tab === t} className='chip' style={tab === t ? { borderColor: 'var(--accent)' } : undefined} onClick={() => setTab(t)}>
            {t === 'result' ? 'Result' : 'Steps (' + sum.steps.length + ')'}
          </button>
        ))}
      </div>
      {tab === 'result' && (work ? <MultiFileWorkspace title={work.title} files={work.files} /> : <p className='text-[color:var(--muted)]'>No files yet. They appear here when the Coder makes them.</p>)}
      {tab === 'steps' && (
        <ul className='card p-3'>
          {sum.steps.length === 0 && <li>Nothing done yet.</li>}
          {sum.steps.map((x, i) => <li key={i} className='truncate py-0.5' style={x.ok ? undefined : { color: 'var(--muted)' }}>{(x.ok ? '✓ ' : '· ') + x.text}</li>)}
        </ul>
      )}
    </div>
  );
}
