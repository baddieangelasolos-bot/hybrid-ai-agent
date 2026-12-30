'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { useChatActions, useChatMeta } from '@/components/AppProviders';
import { SESSIONS_KEY, PROGRESS, firstMessage, report, summarize, type CodeSession, type Summary } from '@/lib/codesessions';
import { storage } from '@/lib/storage';
import { loadThread, newId } from '@/lib/threads';

export default function SessionsPage() {
  const router = useRouter();
  const actions = useChatActions();
  const { threads } = useChatMeta();
  const [list, setList] = useState<CodeSession[] | null>(null);
  const [goal, setGoal] = useState('');
  const [existing, setExisting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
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
      {list?.map((s) => {
        const saved = threads.some((t) => t.id === s.id);
        const sum = sums[s.id];
        const step = sum ? PROGRESS[sum.stage] : 1;
        const last = sum?.steps.at(-1);
        return (
          <section key={s.id} className='card mb-2 p-3 text-[13px]'>
            <p className='text-sm font-medium'>{s.goal}</p>
            <p className='mt-0.5 text-[12px] text-[color:var(--muted)]'>{(s.repo ? 'My repository' : 'New project') + ' · ' + new Date(s.createdAt).toLocaleDateString()}</p>
            <div className='mt-2 flex gap-1' role='img' aria-label={'Stage: ' + (sum?.stage ?? 'planning')}>
              {[1, 2, 3].map((n) => <span key={n} className='h-1.5 flex-1 rounded-full' style={{ background: n <= step ? 'var(--accent)' : 'var(--surface-2)' }} />)}
            </div>
            <p className='mt-1.5'><strong>{sum?.stage ?? 'planning'}</strong> · {sum?.files.length ?? 0} file(s) · {sum?.commits ?? 0} commit(s)</p>
            {last && <p className='mt-0.5 truncate text-[color:var(--muted)]'>Last: {last.text}</p>}
            {open === s.id && sum && <ul className='mt-2'>{sum.steps.slice(-20).map((x, i) => <li key={i} className='truncate' style={x.ok ? undefined : { color: 'var(--muted)' }}>{(x.ok ? '✓ ' : '· ') + x.text}</li>)}</ul>}
            <div className='mt-2 flex flex-wrap gap-2'>
              {saved && <button className='chip' onClick={() => { void actions.openThread(s.id); router.push('/'); }}>Open chat</button>}
              {sum && sum.steps.length > 0 && <button className='chip' aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>Steps</button>}
              {sum && <button className='chip' onClick={() => exportReport(s, sum)}>Report</button>}
              <button className='chip' onClick={() => save(list.filter((x) => x.id !== s.id))}>Remove</button>
            </div>
          </section>
        );
      })}
    </PageScroll>
  );
}
