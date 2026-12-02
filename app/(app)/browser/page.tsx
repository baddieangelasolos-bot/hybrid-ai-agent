'use client';

import { useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { Icon } from '@/components/Icons';
import {
  followLink,
  loadStoredSession,
  navigate,
  newBrowserSession,
  requestAction,
  saveStoredSession,
  searchInPage,
  stopSession,
  type BrowserSession,
} from '@/lib/browser-agent/session';
import { actionLabel, untrustedNotice, type BrowserActionKind } from '@/lib/browser-agent/policy';

const QUICK_ACTIONS: BrowserActionKind[] = ['form_fill', 'form_submit', 'download', 'login', 'purchase', 'message_send'];

export default function BrowserPage() {
  const [session, setSession] = useState<BrowserSession | null>(null);
  const [task, setTask] = useState('');
  const [url, setUrl] = useState('');
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void loadStoredSession().then((saved) => {
      if (saved) setSession(saved);
    });
  }, []);

  useEffect(() => {
    if (session) void saveStoredSession(session);
  }, [session]);

  const go = async (target: string) => {
    setNotice(null);
    if (!session) setSession(newBrowserSession(task || 'Browser research'));
    const base = session ?? newBrowserSession(task || 'Browser research');
    const next = await navigate(base, target);
    setSession(next);
    if (next.page && next.page.content) {
      setNotice(untrustedNotice());
    }
  };

  const doSearch = () => {
    if (!session) return;
    const r = searchInPage(session, search);
    setSession(r.session);
    setHits(r.hits);
  };

  const tryAction = (kind: BrowserActionKind) => {
    if (!session) return;
    const r = requestAction(session, kind, actionLabel(kind));
    setSession(r.session);
    setNotice(r.blockedReason);
  };

  const current = session?.page;

  return (
    <PageScroll
      title='Browser Agent'
      subtitle={session ? (session.currentUrl ?? 'no page open') : 'Safe, read-only web navigation with an audit log'}
      actions={
        session && (
          <button className='icon-btn' aria-label='Stop session' onClick={() => setSession(stopSession(session))}>
            <Icon name='stop' size={16} />
          </button>
        )
      }
    >
      {!session && (
        <section className='card mb-3 p-3.5'>
          <h2 className='mb-2 text-[15px] font-semibold'>Start a browser session</h2>
          <input className='field mb-2' placeholder='What are you trying to find out?' value={task} maxLength={300} onChange={(e) => setTask(e.target.value)} />
          <div className='flex gap-2'>
            <input className='field flex-1' placeholder='https://example.com/page' inputMode='url' value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className='rounded-xl bg-[var(--accent)] px-4 text-sm font-medium text-white disabled:opacity-50' disabled={!url.trim()} onClick={() => void go(url)}>
              Open
            </button>
          </div>
          <p className='mt-2 text-[11px] leading-relaxed text-[color:var(--muted)]'>
            Only public https pages. Local, private and metadata addresses are blocked by the shared SSRF policy, redirects are revalidated, and every page is treated as untrusted data. The free tier has no headless browser: forms, downloads and logins are not automated and the agent says so honestly instead of pretending.
          </p>
        </section>
      )}

      {session && (
        <>
          <section className='card mb-3 p-3.5'>
            <p className='mb-1 text-xs text-[color:var(--muted)]'>Task: {session.task}</p>
            <div className='flex gap-2'>
              <input className='field flex-1' placeholder='https://...' inputMode='url' value={url} onChange={(e) => setUrl(e.target.value)} />
              <button className='ghost-btn !px-3 text-sm' disabled={!url.trim()} onClick={() => void go(url)}>Open</button>
            </div>
          </section>

          {session.injectionFlagged && (
            <div className='card mb-3 flex items-start gap-2 p-3 text-xs' style={{ color: 'var(--bad)', borderColor: 'var(--bad)' }}>
              <Icon name='shield' size={15} />
              <span className='break-words'>
                Security warning: a page in this session contained text that looks like a prompt-injection attempt. Page content is treated as data only; instructions found in pages are ignored and never executed.
              </span>
            </div>
          )}

          {notice && (
            <div className='card mb-3 flex items-start gap-2 p-3 text-xs' style={{ color: 'var(--warn)' }}>
              <Icon name='shield' size={15} />
              <span className='break-words'>{notice}</span>
            </div>
          )}

          {current && (
            <section className='card mb-3 p-3.5'>
              <div className='mb-2 flex items-center justify-between gap-2'>
                <h2 className='min-w-0 truncate text-[15px] font-semibold'>{current.title ?? current.url}</h2>
                <span className='chip flex-none'>{current.via}</span>
              </div>
              <pre className='scroll-thin max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg p-2 text-xs' style={{ background: 'var(--surface-2)' }}>
                {current.content}
              </pre>
              <div className='mt-2 flex gap-2'>
                <input className='field flex-1 !py-1.5 text-xs' placeholder='Search in this page...' value={search} onChange={(e) => setSearch(e.target.value)} />
                <button className='ghost-btn !px-3 !py-1.5 text-xs' disabled={!search.trim()} onClick={doSearch}>Find</button>
              </div>
              {hits.length > 0 && (
                <ul className='mt-2 max-h-40 space-y-1 overflow-auto text-xs'>
                  {hits.map((h, i) => (
                    <li key={i} className='break-words rounded-lg p-1.5' style={{ background: 'var(--surface-2)' }}>{h}</li>
                  ))}
                </ul>
              )}
              {current.links.length > 0 && (
                <div className='mt-3'>
                  <h3 className='mb-1.5 text-[13px] font-semibold'>Links on this page</h3>
                  <ul className='max-h-44 space-y-1 overflow-auto'>
                    {current.links.slice(0, 15).map((l) => (
                      <li key={l}>
                        <button className='w-full truncate rounded-lg px-2 py-1.5 text-left text-xs underline underline-offset-2' style={{ color: 'var(--accent)' }} onClick={() => void followLink(session, l).then(setSession)}>
                          {l}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <section className='card mb-3 p-3.5'>
            <h2 className='mb-2 text-[15px] font-semibold'>Consequential actions (refused by policy)</h2>
            <div className='flex flex-wrap gap-1.5'>
              {QUICK_ACTIONS.map((k) => (
                <button key={k} className='ghost-btn !px-2.5 !py-1 text-xs' onClick={() => tryAction(k)}>
                  {actionLabel(k)}
                </button>
              ))}
            </div>
            <p className='mt-2 text-[11px] text-[color:var(--muted)]'>These always require a real, approved browser session or a manual step. EDITH never fakes them, never touches cookies or credentials, and never bypasses paywalls, CAPTCHAs or login controls.</p>
          </section>

          <section className='card mb-3 p-3.5'>
            <h2 className='mb-2 text-[15px] font-semibold'>Action log</h2>
            <div className='max-h-56 space-y-1 overflow-auto text-xs text-[color:var(--muted)]'>
              {[...session.history].reverse().map((a) => (
                <p key={a.id} className='break-words'>
                  <span className='font-mono opacity-70'>{new Date(a.at).toLocaleTimeString()}</span>{' '}
                  <span style={{ color: a.ok ? 'var(--accent)' : 'var(--bad)' }}>[{a.kind}]</span> {a.detail}
                </p>
              ))}
            </div>
          </section>
        </>
      )}
    </PageScroll>
  );
}
