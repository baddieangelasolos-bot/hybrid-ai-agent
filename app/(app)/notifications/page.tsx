'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PageScroll } from '@/components/AppShell';
import { getQuiet, setNotes, setQuiet, useNotes } from '@/components/Notifications';
import type { QuietHours } from '@/lib/notify';

export default function NotificationsPage() {
  const notes = useNotes();
  const [perm, setPerm] = useState('unsupported');
  const [quiet, setQ] = useState<QuietHours>({ on: false, from: 22, to: 7 });
  useEffect(() => {
    if (typeof Notification !== 'undefined') setPerm(Notification.permission);
    setQ(getQuiet());
  }, []);
  const save = (q: QuietHours) => {
    setQ(q);
    setQuiet(q);
  };
  const hour = (label: string, value: number, key: 'from' | 'to') => (
    <label className='flex items-center gap-1.5'>
      {label}
      <select className='field !w-auto !py-1' value={value} onChange={(e) => save({ ...quiet, [key]: Number(e.target.value) })}>
        {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0') + ':00'}</option>)}
      </select>
    </label>
  );

  return (
    <PageScroll title='Notifications' subtitle='Kept on this device'>
      <section className='card mb-3 p-3 text-[13.5px]'>
        {perm === 'default' && (
          <div className='flex items-center justify-between gap-3'>
            <span>Show a pop-up on this device when EDITH is in the background.</span>
            <button className='chip flex-none' onClick={() => void Notification.requestPermission().then(setPerm)}>Allow</button>
          </div>
        )}
        {perm === 'granted' && <p>Device pop-ups are allowed. They only work while EDITH is open in the background.</p>}
        {perm === 'denied' && <p>Pop-ups are blocked in the browser settings. The list below still works.</p>}
        {perm === 'unsupported' && <p>This browser has no pop-ups. The list below still works.</p>}
        <label className='mt-2 flex items-center gap-2'>
          <input type='checkbox' checked={quiet.on} onChange={(e) => save({ ...quiet, on: e.target.checked })} /> Quiet hours (no pop-ups)
        </label>
        {quiet.on && <div className='mt-2 flex gap-3'>{hour('From', quiet.from, 'from')}{hour('To', quiet.to, 'to')}</div>}
      </section>
      {notes.length > 0 && (
        <div className='mb-2 flex justify-end gap-2'>
          <button className='chip' onClick={() => setNotes(notes.map((n) => ({ ...n, read: true })))}>Mark all read</button>
          <button className='chip' onClick={() => setNotes([])}>Clear</button>
        </div>
      )}
      {notes.length === 0 && <p className='text-sm text-[color:var(--muted)]'>Nothing yet. Phone task results and replies that finish in the background show up here.</p>}
      {notes.map((n) => (
        <Link key={n.key} href={n.href} className='card mb-2 block p-3' onClick={() => setNotes(notes.map((x) => (x.key === n.key ? { ...x, read: true } : x)))}>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-sm font-medium' style={n.type === 'failed' ? { color: 'var(--bad)' } : undefined}>{n.title}</span>
            {!n.read && <span className='h-2 w-2 flex-none rounded-full' style={{ background: 'var(--accent)' }} aria-label='Unread' />}
          </div>
          <p className='mt-0.5 text-[13px]'>{n.body}</p>
          <p className='mt-1 text-[11.5px] text-[color:var(--muted)]'>{new Date(n.at).toLocaleString()}</p>
        </Link>
      ))}
    </PageScroll>
  );
}
