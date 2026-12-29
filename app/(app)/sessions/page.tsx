'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { useChatActions, useChatMeta } from '@/components/AppProviders';
import { SESSIONS_KEY, firstMessage, report, summarize, type CodeSession, type Summary } from '@/lib/codesessions';
import { storage } from '@/lib/storage';
import { loadThread, newId } from '@/lib/threads';

export default function SessionsPage() {
  const router = useRouter();
  const actions = useChatActions();
  const { threads } = useChatMeta();
  const [list, setList] = useState<CodeSession[] | null>(null);
  const [goal, setGoal] = useState('');
  const [repo, setRepo] = useState('');
  const [open, setOpen] = useState<{ id: string; sum: Summary } | null>(null);

  useEffect(() => {
    void storage.load<CodeSession[]>(SESSIONS_KEY).then((r) => setList(Array.isArray(r.value) ? r.value : []));
  }, []);

  const save = (next: CodeSession[]) => {
    setList(next);
    void storage.save(SESSIONS_KEY, next);
  };

  function start() {
    const g = goal.trim();
    if (!g || !list) return;
    const s: CodeSession = { id: newId(), goal: g.slice(0, 300), repo: repo.trim().slice(0, 100), createdAt: Date.now() };
    save([s, ...list].slice(0, 50));
    actions.newChat({ id: s.id, first: { text: firstMessage(s.goal, s.repo), agent: 'coder' } });
    router.push('/');
  }

  async function show(id: string) {
    if (open?.id === id) return setOpen(null);
    setOpen({ id, sum: summarize(await loadThread(id)) });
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
      <section className='card mb-3 flex flex-col gap-2 p-3'>
        <textarea className='field' rows={2} maxLength={300} aria-label='Goal' placeholder='What should be built or fixed?' value={goal} onChange={(e) => setGoal(e.target.value)} />
        <input className='field' maxLength={100} aria-label='Repository' placeholder='Repository (optional), e.g. owner/name' value={repo} onChange={(e) => setRepo(e.target.value)} />
        <button className='neon-btn rounded-xl py-2.5 text-[14.5px]' disabled={!goal.trim() || !list} onClick={start}>Start session</button>
      </section>
      {list?.length === 0 && <p className='text-sm text-[color:var(--muted)]'>No sessions yet.</p>}
      {list?.map((s) => {
        const saved = threads.some((t) => t.id === s.id);
        const sum = open?.id === s.id ? open.sum : null;
        return (
          <section key={s.id} className='card mb-2 p-3'>
            <button className='block w-full text-left' onClick={() => void show(s.id)} aria-expanded={Boolean(sum)}>
              <span className='block text-sm font-medium'>{s.goal}</span>
              <span className='mt-0.5 block text-[12px] text-[color:var(--muted)]'>{(s.repo || 'No repository') + ' · ' + new Date(s.createdAt).toLocaleDateString()}</span>
            </button>
            {sum && (
              <div className='mt-2 text-[13px]'>
                <p>Stage: <strong>{sum.stage}</strong> · {sum.files.length} file(s) · {sum.commits} commit(s)</p>
                <ul className='mt-1'>{sum.steps.slice(-20).map((x, i) => <li key={i} className='truncate' style={x.ok ? undefined : { color: 'var(--muted)' }}>{(x.ok ? '✓ ' : '· ') + x.text}</li>)}</ul>
                <div className='mt-2 flex flex-wrap gap-2'>
                  {saved && <button className='chip' onClick={() => { void actions.openThread(s.id); router.push('/'); }}>Open chat</button>}
                  <button className='chip' onClick={() => exportReport(s, sum)}>Export report</button>
                  <button className='chip' onClick={() => save(list.filter((x) => x.id !== s.id))}>Remove from list</button>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </PageScroll>
  );
}
