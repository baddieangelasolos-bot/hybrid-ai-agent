'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import SessionPanel, { StageBar } from '@/components/SessionPanel';
import { useChatActions } from '@/components/AppProviders';
import { SESSIONS_KEY, firstMessage, report, summarize, type CodeSession, type Summary } from '@/lib/codesessions';
import { storage } from '@/lib/storage';
import { loadThread, newId } from '@/lib/threads';

export default function SessionsPage() {
  const router = useRouter();
  const actions = useChatActions();
  const [list, setList] = useState<CodeSession[] | null>(null);
  const [goal, setGoal] = useState('');
  const [existing, setExisting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [stage, setStage] = useState('all');
  const [sums, setSums] = useState<Record<string, Summary>>({});

  useEffect(() => {
    void storage.load<CodeSession[]>(SESSIONS_KEY).then(async (r) => {
      const all = Array.isArray(r.value) ? r.value : [];
      setList(all);
      const read = await Promise.all(all.map(async (x) => [x.id, summarize(await loadThread(x.id))] as const));
      setSums(Object.fromEntries(read));
    });
  }, []);

  const save = (next: CodeSession[]) => {
    setList(next);
    void storage.save(SESSIONS_KEY, next);
  };

  function start() {
    const g = goal.trim();
    if (!g || !list) return;
    const s: CodeSession = { id: newId(), goal: g.slice(0, 300), repo: existing ? 'my repository' : '', createdAt: Date.now() };
    save([s, ...list].slice(0, 50));
    actions.newChat({ id: s.id, first: { text: firstMessage(s.goal, existing), agent: 'coder' } });
    router.push('/');
  }

  function exportReport(s: CodeSession, sum: Summary) {
    const url = URL.createObjectURL(new Blob([report(s, sum)], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'coding-session.md';
    a.click();
    URL.revokeObjectURL(url);
  }

  const current = list?.find((x) => x.id === open);
  if (current) {
    return (
      <PageScroll title='Session' subtitle='Result, steps and controls'>
        <SessionPanel
          session={current}
          onBack={() => setOpen(null)}
          onReport={(sum) => exportReport(current, sum)}
          onChat={() => { void actions.openThread(current.id); router.push('/'); }}
          onSend={(text) => { void actions.openThread(current.id, { text, agent: 'coder' }); router.push('/'); }}
        />
      </PageScroll>
    );
  }

  return (
    <PageScroll title='Coding Sessions' subtitle='A chat with a goal, its files and its commits'>
      <div className='mb-3 grid grid-cols-3 gap-2 text-center'>
        {([['Sessions', list?.length ?? 0], ['Files made', Object.values(sums).reduce((n, x) => n + x.files.length, 0)], ['Commits', Object.values(sums).reduce((n, x) => n + x.commits, 0)]] as const).map(([label, n]) => (
          <div key={label} className='card p-2.5'>
            <div className='text-xl font-semibold'>{n}</div>
            <div className='text-[11.5px] text-[color:var(--muted)]'>{label}</div>
          </div>
        ))}
      </div>
      <section className='card mb-3 flex flex-col gap-2 p-3'>
        <textarea className='field' rows={2} maxLength={300} aria-label='Goal' placeholder='What should be built or fixed?' value={goal} onChange={(e) => setGoal(e.target.value)} />
        <label className='flex items-center gap-2 px-1 text-[13px]'>
          <input type='checkbox' checked={existing} onChange={(e) => setExisting(e.target.checked)} /> Work on my app&apos;s code (reads the repository)
        </label>
        <button className='neon-btn rounded-xl py-2.5 text-[14.5px]' disabled={!goal.trim() || !list} onClick={start}>Start session</button>
      </section>
      {list?.length === 0 && <p className='text-sm text-[color:var(--muted)]'>No sessions yet.</p>}
      {!!list?.length && <input className='field mb-2' type='search' aria-label='Search sessions' placeholder='Search by goal, repository or date' value={find} onChange={(e) => setFind(e.target.value)} />}
      {!!list?.length && (
        <div className='mb-2 flex flex-wrap gap-2' role='group' aria-label='Filter by stage'>
          {['all', 'planning', 'proposed', 'pushed'].map((x) => <button key={x} type='button' className='chip' aria-pressed={stage === x} style={stage === x ? { borderColor: 'var(--accent)' } : undefined} onClick={() => setStage(x)}>{x}</button>)}
        </div>
      )}
      {list?.filter((s) => stage === 'all' || (sums[s.id]?.stage ?? 'planning') === stage).filter((s) => (s.goal + ' ' + s.repo + ' ' + new Date(s.createdAt).toLocaleDateString()).toLowerCase().includes(find.trim().toLowerCase())).map((s) => {
        const sum = sums[s.id];
        const last = sum?.steps.at(-1);
        return (
          <section key={s.id} className='card mb-2 p-3 text-[13px]'>
            <p className='text-sm font-medium'>{s.goal}</p>
            <p className='mt-0.5 text-[12px] text-[color:var(--muted)]'>{(s.repo ? 'My repository' : 'New project') + ' · ' + new Date(s.createdAt).toLocaleDateString()}</p>
            <div className='mt-2'><StageBar stage={sum?.stage ?? 'planning'} /></div>
            <p className='mt-1.5'><strong>{sum?.stage ?? 'planning'}</strong> · {sum?.files.length ?? 0} file(s) · {sum?.commits ?? 0} commit(s)</p>
            {last && <p className='mt-0.5 truncate text-[color:var(--muted)]'>Last: {last.text}</p>}
            <div className='mt-2 flex flex-wrap gap-2'>
              <button className='chip' onClick={() => setOpen(s.id)}>Open panel</button>
              <button className='chip' onClick={() => save(list.filter((x) => x.id !== s.id))}>Remove</button>
            </div>
          </section>
        );
      })}
    </PageScroll>
  );
}
