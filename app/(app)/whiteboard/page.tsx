'use client';

import { useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { BOARD_MAX } from '@/lib/board';

export default function WhiteboardPage() {
  const { whiteboard, whiteboardUpdatedAt, setWhiteboard, notify } = useApp();
  const [confirmClear, setConfirmClear] = useState(false);
  const n = whiteboard.length;
  const when = whiteboardUpdatedAt ? new Date(whiteboardUpdatedAt).toLocaleString() : 'never';

  return (
    <PageScroll title='Whiteboard' subtitle='Notes your agents can read and write'>
      <div className='card p-3'>
        <label htmlFor='board-text' className='sr-only'>Whiteboard text</label>
        <textarea
          id='board-text'
          className='field scroll-thin min-h-[52dvh] w-full resize-y font-mono text-[13.5px] leading-relaxed'
          value={whiteboard}
          maxLength={BOARD_MAX}
          placeholder={'Write instructions or plans for your agents here.\n\nFor example:\n- Always answer in short Bangla sentences.\n- I am studying for HSC; explain with examples.'}
          onChange={(e) => setWhiteboard(e.target.value)}
        />
        <div className='mt-2 flex items-center justify-between text-xs text-[color:var(--muted)]'>
          <span style={n > BOARD_MAX * 0.95 ? { color: '#f87171' } : undefined}>{n.toLocaleString()} / {BOARD_MAX.toLocaleString()}</span>
          <span>Saved {when}</span>
        </div>
        <div className='mt-3 flex flex-wrap gap-2'>
          <button
            className='btn-ghost'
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
            Copy
          </button>
          <button
            className='btn-ghost'
            disabled={n === 0}
            onClick={() => {
              if (!confirmClear) return setConfirmClear(true);
              setWhiteboard('');
              setConfirmClear(false);
              notify('Whiteboard cleared.');
            }}
          >
            {confirmClear ? 'Tap again to clear everything' : 'Clear'}
          </button>
        </div>
      </div>
      <p className='mt-3 px-1 text-xs leading-snug text-[color:var(--muted)]'>
        Agents with this tool (Coder, Researcher, Reasoner, Study Buddy and your own agents) can read the board and add to it. Say &quot;save this to the whiteboard&quot; in a chat. Incognito chats never write here. The board is kept on this device and in your Google Drive when it is connected.
      </p>
    </PageScroll>
  );
}
