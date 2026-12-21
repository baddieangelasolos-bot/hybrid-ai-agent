'use client';

import { useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { Icon } from '@/components/Icons';
import { FactRow } from '@/components/SettingsUI';
import { BOARD_MAX } from '@/lib/board';

const IDEAS = [
  'Answer in short Bangla sentences.',
  'I am studying for HSC. Explain with simple examples.',
  'Use bullet points and keep it brief.',
  'Always show the steps when solving a problem.',
];

/** Whiteboard = EDITH's memory. The notes and the remembered facts are read automatically in every normal chat. */
export default function WhiteboardPage() {
  const { whiteboard, whiteboardUpdatedAt, setWhiteboard, notify, facts, addFactManual, editFact, removeFact, settings } = useApp();
  const [tab, setTab] = useState<'notes' | 'facts'>('notes');
  const [confirmClear, setConfirmClear] = useState(false);
  const [newFact, setNewFact] = useState('');
  const n = whiteboard.length;
  const pct = Math.min(100, Math.round((n / BOARD_MAX) * 100));
  const when = whiteboardUpdatedAt ? new Date(whiteboardUpdatedAt).toLocaleString() : '';
  const live = settings.memoryEnabled;

  return (
    <PageScroll title='Whiteboard' subtitle='What EDITH remembers about you'>
      <div className='card stagger mb-4 flex items-center gap-3 p-3.5'>
        <span className='live-dot' data-on={live} aria-hidden='true' />
        <div className='min-w-0 flex-1'>
          <div className='text-[14.5px] font-medium'>{live ? 'EDITH reads this in every chat' : 'Memory is switched off'}</div>
          <div className='text-xs text-[color:var(--muted)]'>
            {live ? 'Your notes and facts are used automatically. Incognito chats skip them.' : 'Turn Memory on in Settings so facts are saved. Your notes below are still used.'}
          </div>
        </div>
      </div>

      <div className='seg mb-4' role='tablist' aria-label='Whiteboard sections'>
        <button role='tab' aria-selected={tab === 'notes'} data-active={tab === 'notes'} onClick={() => setTab('notes')}>
          <Icon name='pen' size={15} /> Notes
        </button>
        <button role='tab' aria-selected={tab === 'facts'} data-active={tab === 'facts'} onClick={() => setTab('facts')}>
          <Icon name='brain' size={15} /> Facts <span className='chip ml-1'>{facts.length}</span>
        </button>
        <span className='seg-thumb' style={{ transform: tab === 'notes' ? 'translateX(0)' : 'translateX(100%)' }} />
      </div>

      {tab === 'notes' ? (
        <div className='page-in'>
          <div className='card p-3'>
            <label htmlFor='board-text' className='sr-only'>Whiteboard notes</label>
            <textarea
              id='board-text'
              className='field scroll-thin min-h-[40dvh] w-full resize-y font-mono text-[13.5px] leading-relaxed'
              value={whiteboard}
              maxLength={BOARD_MAX}
              placeholder={'Write anything EDITH should always know or follow.\n\nFor example:\n- Always answer in short Bangla sentences.\n- I am studying for HSC; explain with examples.'}
              onChange={(e) => setWhiteboard(e.target.value)}
            />
            <div className='mt-3 flex items-center gap-3 text-xs text-[color:var(--muted)]'>
              <div className='meter flex-1'><span style={{ width: pct + '%', background: pct > 95 ? 'var(--bad)' : undefined }} /></div>
              <span className='tabular-nums'>{n.toLocaleString()} / {BOARD_MAX.toLocaleString()}</span>
            </div>
            <div className='mt-1 flex items-center gap-1.5 text-xs text-[color:var(--muted)]'>
              {whiteboardUpdatedAt ? (
                <>
                  <span style={{ color: 'var(--good)' }}><Icon name='check' size={13} /></span> Saved {when}
                </>
              ) : (
                'Nothing saved yet'
              )}
            </div>
            <div className='mt-3 flex flex-wrap gap-2'>
              <button
                className='ghost-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm'
                disabled={n === 0}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(whiteboard);
                    notify('Whiteboard copied.');
                  } catch {
                    notify('Copying was blocked by the browser.');
                  }
                }}
              >
                <Icon name='copy' size={15} /> Copy
              </button>
              <button
                className='ghost-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm'
                disabled={n === 0}
                onClick={() => {
                  if (!confirmClear) return setConfirmClear(true);
                  setWhiteboard('');
                  setConfirmClear(false);
                  notify('Whiteboard cleared.');
                }}
              >
                <Icon name='trash' size={15} /> {confirmClear ? 'Tap again to clear everything' : 'Clear'}
              </button>
            </div>
          </div>

          <h2 className='mb-2 mt-6 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>Quick ideas</h2>
          <div className='flex flex-wrap gap-2'>
            {IDEAS.map((t) => (
              <button
                key={t}
                className='idea'
                disabled={whiteboard.includes(t) || n + t.length + 3 > BOARD_MAX}
                onClick={() => setWhiteboard(whiteboard.trim() ? whiteboard.replace(/\s+$/, '') + '\n- ' + t : '- ' + t)}
              >
                <Icon name='plus' size={13} /> {t}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className='page-in'>
          <div className='card p-3.5'>
            <div className='mb-3 flex gap-2'>
              <input
                className='field !py-2'
                value={newFact}
                placeholder='Add something EDITH should remember'
                aria-label='New fact'
                onChange={(e) => setNewFact(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newFact.trim()) {
                    void addFactManual(newFact);
                    setNewFact('');
                  }
                }}
              />
              <button className='neon-btn flex-none rounded-xl px-4 py-2 text-sm' disabled={!newFact.trim()} onClick={() => { void addFactManual(newFact); setNewFact(''); }}>
                Add
              </button>
            </div>
            {facts.length === 0 ? (
              <p className='py-6 text-center text-sm text-[color:var(--muted)]'>Nothing yet. Say &ldquo;remember that I prefer short answers&rdquo; in a chat, or add a fact above.</p>
            ) : (
              <div className='stagger flex flex-col gap-1.5'>
                {facts.map((f) => <FactRow key={f.id + f.ts} id={f.id} fact={f.fact} tag={f.tag} ts={f.ts} source={f.source} expires={f.expires} onSave={(id, t) => void editFact(id, t)} onDelete={(id) => void removeFact(id)} />)}
              </div>
            )}
          </div>
        </div>
      )}

      <p className='mt-4 px-1 text-xs leading-snug text-[color:var(--muted)]'>
        You can change everything here at any time. Agents can add to it when you say &ldquo;save this to the whiteboard&rdquo; or &ldquo;remember that...&rdquo;. It is kept on this device and in your Google Drive when it is connected.
      </p>
    </PageScroll>
  );
}
