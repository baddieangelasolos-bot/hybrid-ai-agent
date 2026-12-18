'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { PageScroll } from './AppShell';
import { Icon, type IconName } from './Icons';
import { KIND_LABEL, kindOf } from '@/lib/memory';

export function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className='mb-6 scroll-mt-20'>
      <h2 className='mb-2 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>{title}</h2>
      <div className='card divide-y divide-[color:var(--line)]'>{children}</div>
    </section>
  );
}

export function Row({ icon, label, hint, children, stack }: { icon?: IconName; label: string; hint?: string; children?: ReactNode; stack?: boolean }) {
  return (
    <div className={'p-3.5 ' + (stack ? '' : 'flex items-center justify-between gap-3')}>
      <div className='flex min-w-0 items-center gap-3'>
        {icon && <span className='grid h-9 w-9 flex-none place-items-center rounded-xl' style={{ background: 'var(--surface-2)' }}><Icon name={icon} size={17} /></span>}
        <div className='min-w-0'>
          <div className='text-[15px] font-medium'>{label}</div>
          {hint && <div className='text-xs leading-snug text-[color:var(--muted)]'>{hint}</div>}
        </div>
      </div>
      {children && <div className={stack ? 'mt-3' : 'flex-none'}>{children}</div>}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role='switch' aria-checked={on} aria-label={label} className='switch' onClick={() => onChange(!on)} />;
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string; icon?: IconName }[]; onChange: (v: T) => void }) {
  return (
    <div className='flex rounded-xl p-1' style={{ background: 'var(--surface-2)' }}>
      {options.map((o) => (
        <button
          key={o.id}
          className='flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition'
          style={value === o.id ? { background: 'var(--surface)', boxShadow: '0 1px 3px rgba(0,0,0,.25)', color: 'var(--ink)' } : { color: 'var(--muted)' }}
          onClick={() => onChange(o.id)}
        >
          {o.icon && <Icon name={o.icon} size={14} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Text field that keeps its own draft and saves when you leave it, so typing never re-renders the whole app. */
export function TextField({ label, value, onCommit, placeholder, multiline }: { label: string; value: string; onCommit: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const common = { className: 'field', value: v, placeholder, onBlur: () => v !== value && onCommit(v.trim()), 'aria-label': label };
  return (
    <label className='block p-3.5'>
      <span className='mb-1.5 block text-[13px] font-medium text-[color:var(--muted)]'>{label}</span>
      {multiline ? <textarea rows={3} {...common} onChange={(e) => setV(e.target.value)} /> : <input type='text' {...common} onChange={(e) => setV(e.target.value)} />}
    </label>
  );
}

export function FactRow({ id, fact, tag, ts, source, expires, onSave, onDelete }: { id: string; fact: string; tag?: string; ts?: number; source?: 'you' | 'edith'; expires?: number; onSave: (id: string, t: string) => void; onDelete: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(fact);
  if (editing) {
    return (
      <div className='card-flat flex items-center gap-2 px-2 py-2'>
        <input className='field !py-2' value={v} autoFocus onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && v.trim() && (onSave(id, v), setEditing(false))} aria-label='Edit memory' />
        <button className='neon-btn flex-none rounded-lg px-3 py-2 text-sm' disabled={!v.trim()} onClick={() => { onSave(id, v); setEditing(false); }}>Save</button>
        <button className='icon-btn !h-9 !w-9 flex-none' aria-label='Cancel' onClick={() => { setV(fact); setEditing(false); }}><Icon name='x' size={15} /></button>
      </div>
    );
  }
  return (
    <div className='card-flat flex items-center justify-between gap-2 px-3 py-2 text-sm'>
      <span className='min-w-0'>
        <span className='block break-words'>{fact}</span>
        {(tag || ts) && (
          <span className='mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[color:var(--muted)]'>
            {tag && <span className='chip'>{KIND_LABEL[kindOf(tag)]}</span>}
            {source && <span>{source === 'edith' ? 'saved by EDITH' : 'edited by you'}</span>}
            {ts && <span>{new Date(ts).toLocaleDateString()}</span>}
            {expires !== undefined && <span>{expires > Date.now() ? 'expires in ' + Math.max(1, Math.round((expires - Date.now()) / 3600_000)) + ' h' : 'expired, no longer used'}</span>}
          </span>
        )}
      </span>
      <span className='flex flex-none'>
        <button className='icon-btn !h-8 !w-8' aria-label='Edit' onClick={() => { setV(fact); setEditing(true); }}><Icon name='pen' size={15} /></button>
        <button className='icon-btn !h-8 !w-8' aria-label='Forget' onClick={() => onDelete(id)}><Icon name='trash' size={15} /></button>
      </span>
    </div>
  );
}

/** A settings page that opens from the Settings list: title, back link, then its sections. */
export function SubPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <PageScroll title={title} subtitle={subtitle}>
      <Link href='/settings' className='mb-3 inline-flex items-center gap-1 rounded-lg py-1 text-sm text-[color:var(--muted)]'>
        <Icon name='left' size={15} /> Settings
      </Link>
      {children}
    </PageScroll>
  );
}
