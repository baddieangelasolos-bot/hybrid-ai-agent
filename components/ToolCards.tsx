'use client';

import { useState } from 'react';
import { Icon } from './Icons';
import { useApp } from './AppProviders';

export interface TodoItem {
  text: string;
  status: 'pending' | 'in_progress' | 'done';
}

/** The agent's plan for a multi-step job. It is sent again with fresh statuses as the work moves on. */
export function TodoCard({ items }: { items?: TodoItem[] }) {
  if (!Array.isArray(items)) return null; // a saved or broken reply must not crash the chat
  const done = items.filter((i) => i.status === 'done').length;
  return (
    <div className='card my-2 p-3' aria-label='Plan'>
      <div className='mb-2 flex items-center justify-between text-xs text-[color:var(--muted)]'>
        <span className='font-medium uppercase tracking-wide'>Plan</span>
        <span>{done} of {items.length} done</span>
      </div>
      <ul className='space-y-1.5'>
        {items.map((it, i) => (
          <li key={i} className='flex items-start gap-2 text-[14px] leading-snug'>
            <span className='mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full border' style={{ borderColor: it.status === 'pending' ? 'var(--line)' : 'var(--accent)', background: it.status === 'done' ? 'var(--accent)' : 'transparent' }}>
              {it.status === 'done' && <Icon name='check' size={11} />}
              {it.status === 'in_progress' && <span className='h-1.5 w-1.5 rounded-full' style={{ background: 'var(--accent)' }} />}
            </span>
            <span style={it.status === 'done' ? { opacity: 0.55, textDecoration: 'line-through' } : undefined}>{it.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Text the agent wants the user to paste somewhere. The user taps Copy (browsers only allow copying after a tap). */
export function CopyCard({ text, label }: { text: string; label: string }) {
  const { notify } = useApp();
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } catch {
      notify('Copying was blocked by the browser. Select the text and copy it by hand.');
    }
  }
  return (
    <div className='card my-2 overflow-hidden'>
      <div className='flex items-center justify-between px-3 py-2 text-xs text-[color:var(--muted)]'>
        <span className='truncate'>{label}</span>
        <button className='btn-ghost !px-2.5 !py-1 text-xs' onClick={() => void copy()} aria-label={'Copy ' + label}>{done ? 'Copied' : 'Copy'}</button>
      </div>
      <pre className='scroll-thin max-h-56 overflow-auto whitespace-pre-wrap break-words px-3 pb-3 text-[13px]'>{text}</pre>
    </div>
  );
}
