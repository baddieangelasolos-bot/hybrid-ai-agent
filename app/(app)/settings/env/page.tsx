'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '@/components/AppProviders';
import { Icon } from '@/components/Icons';
import { Seg, Section, SubPage } from '@/components/SettingsUI';
import { apiRequest } from '@/lib/api';

interface EnvVar {
  key: string;
  type: string;
  targets: string[];
  value: string | null;
  updatedAt: number;
  comment: string;
  live: boolean;
  dangerous: boolean;
}

interface EnvResp {
  ok: boolean;
  configured: boolean;
  vars: EnvVar[];
  message?: string;
}

type VarType = 'plain' | 'sensitive';

/** Same rule as the server: names that look like secrets default to write-only. */
const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|COOKIE|WEBHOOK|HOOK_URL|^CUSTOM_)/i;
const guessType = (name: string): VarType => (SECRET_NAME.test(name) ? 'sensitive' : 'plain');
const TARGET_LABEL: Record<string, string> = { production: 'Production', preview: 'Preview', development: 'Development' };

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return createPortal(
    <div className='fixed inset-0 z-[75] flex items-end justify-center sm:items-center' role='dialog' aria-modal='true' aria-label={title}>
      <div className='backdrop-in absolute inset-0 bg-black/60' onClick={onClose} />
      <div className='sheet-in glass-strong relative w-full max-w-md rounded-t-3xl p-4 sm:rounded-3xl' style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 14px)', boxShadow: 'var(--shadow)' }}>
        <div className='mb-3 flex items-center justify-between'>
          <h3 className='text-base font-semibold'>{title}</h3>
          <button className='icon-btn !h-8 !w-8' aria-label='Close' onClick={onClose}>
            <Icon name='x' size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const chip = 'inline-flex items-center rounded-full px-2 py-0.5 text-[11px]';

export default function EnvPage() {
  const { notify } = useApp();
  const [data, setData] = useState<EnvResp | null>(null);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState(0);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ key: string; value: string; type: VarType; redeploy: boolean }>({ key: '', value: '', type: 'plain', redeploy: false });
  const [typeTouched, setTypeTouched] = useState(false);
  const [edit, setEdit] = useState<{ v: EnvVar; value: string; type: VarType; redeploy: boolean } | null>(null);
  const [del, setDel] = useState<{ v: EnvVar; redeploy: boolean } | null>(null);
  const [confirmDanger, setConfirmDanger] = useState<{ run: () => Promise<void>; text: string } | null>(null);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    const r = await apiRequest<EnvResp>('/api/env');
    if (r.ok && r.data) {
      setData(r.data);
      setError('');
      setSyncedAt(Date.now());
    } else {
      setError(r.message || 'Could not load the variables.');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    const onVis = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
    };
  }, [load]);

  const vars = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.vars ?? []).filter((v) => !q || v.key.toLowerCase().includes(q));
  }, [data, query]);
  const pending = (data?.vars ?? []).filter((v) => !v.live).length;

  /** Runs a save/delete; if the server wants an explicit confirmation for a dangerous name, asks first. */
  async function mutate(method: 'POST' | 'DELETE', body: Record<string, unknown>, okText: string, danger?: string): Promise<boolean> {
    setBusy(true);
    const r = await apiRequest<{ ok: boolean; needsConfirm?: boolean; redeploy?: { ok: boolean; detail: string } | null }>('/api/env', { method, body });
    setBusy(false);
    if (r.status === 409 && r.data?.needsConfirm) {
      setConfirmDanger({
        text: danger ?? r.message,
        run: async () => {
          setConfirmDanger(null);
          setBusy(true);
          const again = await apiRequest<{ ok: boolean; redeploy?: { ok: boolean; detail: string } | null }>('/api/env', { method, body: { ...body, confirm: true } });
          setBusy(false);
          if (again.ok) {
            notify(okText);
            setEdit(null);
            setDel(null);
            void load();
          } else notify(again.message);
        },
      });
      return false;
    }
    if (!r.ok) {
      setFormError(r.message);
      notify(r.message);
      return false;
    }
    const dep = r.data?.redeploy;
    notify(okText + (dep ? (dep.ok ? ' Redeploy started.' : ' Redeploy failed: ' + dep.detail) : ' Redeploy to make it live.'));
    void load();
    return true;
  }

  async function add() {
    setFormError('');
    const ok = await mutate('POST', { key: form.key.trim(), value: form.value, type: form.type, redeploy: form.redeploy }, 'Saved ' + form.key.trim() + ' to Vercel.');
    if (ok) {
      setForm({ key: '', value: '', type: 'plain', redeploy: false });
      setTypeTouched(false);
      setAdding(false);
    }
  }

  async function redeployNow() {
    setBusy(true);
    const r = await apiRequest<{ redeploy?: { ok: boolean; detail: string } }>('/api/env', { method: 'POST', body: { action: 'redeploy' } });
    setBusy(false);
    notify(r.ok && r.data?.redeploy?.ok ? 'Redeploy started. It takes about a minute.' : 'Redeploy failed: ' + (r.data?.redeploy?.detail ?? r.message));
  }

  const typeLabel = (t: string) => (t === 'plain' ? 'Plain' : t === 'sensitive' ? 'Sensitive' : t === 'encrypted' ? 'Encrypted' : t);

  return (
    <SubPage title='Environment variables' subtitle='Live from your Vercel project'>
      <div className='mb-3 flex items-center justify-between gap-2 text-xs text-[color:var(--muted)]'>
        <span className='flex items-center gap-1.5'>
          <span className='inline-block h-2 w-2 rounded-full' style={{ background: error ? 'var(--bad)' : 'var(--good, #34d399)' }} />
          {error ? 'Not synced' : syncedAt ? 'Synced with Vercel at ' + new Date(syncedAt).toLocaleTimeString() : 'Syncing...'}
        </span>
        <button className='ghost-btn flex items-center gap-1.5 rounded-lg px-2.5 py-1.5' onClick={() => void load()} aria-label='Sync now'>
          <Icon name='refresh' size={13} /> Sync now
        </button>
      </div>

      {error && <p className='mb-3 rounded-xl p-3 text-sm' style={{ background: 'color-mix(in srgb, var(--bad) 12%, transparent)', color: 'var(--bad)' }}>{error}</p>}
      {data && !data.configured && <p className='mb-3 rounded-xl p-3 text-sm text-[color:var(--muted)]' style={{ background: 'var(--surface-2)' }}>{data.message}</p>}

      {data?.configured && (
        <>
          {pending > 0 && (
            <div className='mb-3 flex items-center justify-between gap-3 rounded-xl p-3 text-sm' style={{ background: 'color-mix(in srgb, var(--warn) 12%, transparent)' }}>
              <span>
                {pending} variable{pending === 1 ? ' is' : 's are'} saved in Vercel but not live in this deployment yet.
              </span>
              <button className='neon-btn flex-none rounded-lg px-3 py-1.5 text-xs' disabled={busy} onClick={() => void redeployNow()}>
                Redeploy now
              </button>
            </div>
          )}

          <div className='mb-3 flex gap-2'>
            <div className='relative flex-1'>
              <span className='pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--muted)]'>
                <Icon name='search' size={15} />
              </span>
              <input className='field !pl-9' placeholder='Search variables' value={query} onChange={(e) => setQuery(e.target.value)} aria-label='Search variables' />
            </div>
            <button className='neon-btn flex flex-none items-center gap-1.5 rounded-xl px-3.5 text-sm' onClick={() => setAdding(true)}>
              <Icon name='plus' size={15} /> Add
            </button>
          </div>

          <Section title={vars.length + ' variable' + (vars.length === 1 ? '' : 's')}>
            {vars.length === 0 && <div className='p-4 text-sm text-[color:var(--muted)]'>{query ? 'No variable matches your search.' : 'No variables yet. Tap Add.'}</div>}
            {vars.map((v) => (
              <div key={v.key} className='p-3.5' data-var={v.key}>
                <div className='flex items-start justify-between gap-2'>
                  <div className='min-w-0'>
                    <code className='break-all text-[14px] font-medium'>{v.key}</code>
                    <div className='mt-1.5 flex flex-wrap items-center gap-1.5'>
                      <span className={chip} style={{ background: 'var(--surface-2)' }}>{typeLabel(v.type)}</span>
                      {v.targets.map((t) => (
                        <span key={t} className={chip} style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}>{TARGET_LABEL[t] ?? t}</span>
                      ))}
                      <span className={chip} style={v.live ? { background: 'rgba(52,211,153,0.14)', color: '#6ee7b7' } : { background: 'rgba(251,191,36,0.14)', color: '#fcd34d' }}>
                        {v.live ? 'live' : 'needs redeploy'}
                      </span>
                    </div>
                  </div>
                  <span className='flex flex-none'>
                    <button className='icon-btn !h-8 !w-8' aria-label={'Edit ' + v.key} onClick={() => setEdit({ v, value: v.value ?? '', type: v.type === 'plain' ? 'plain' : 'sensitive', redeploy: false })}>
                      <Icon name='pen' size={15} />
                    </button>
                    <button className='icon-btn !h-8 !w-8' aria-label={'Delete ' + v.key} onClick={() => setDel({ v, redeploy: false })}>
                      <Icon name='trash' size={15} />
                    </button>
                  </span>
                </div>
                <div className='mt-2 break-all rounded-lg px-2.5 py-1.5 font-mono text-xs' style={{ background: 'var(--surface-2)', color: v.value === null ? 'var(--muted)' : 'var(--ink)' }}>
                  {v.value === null ? 'Hidden (write-only). Edit to replace it.' : v.value}
                </div>
              </div>
            ))}
          </Section>
          <p className='mb-6 px-1 text-[11px] leading-snug text-[color:var(--muted)]'>
            This list is read straight from your Vercel project every 10 seconds, so changes made in the Vercel dashboard show up here too. Secret values are never shown. A changed variable only reaches the running app after a redeploy.
          </p>
        </>
      )}

      {adding && (
        <Dialog title='Add a variable' onClose={() => setAdding(false)}>
          <div className='space-y-3'>
            <label className='block text-xs'>
              <span className='mb-1 block font-medium'>Name</span>
              <input
                className='field font-mono'
                autoCapitalize='characters'
                autoComplete='off'
                spellCheck={false}
                placeholder='MY_VARIABLE'
                value={form.key}
                onChange={(e) => {
                  const key = e.target.value;
                  setForm((f) => ({ ...f, key, type: typeTouched ? f.type : guessType(key) }));
                }}
                aria-label='Variable name'
              />
            </label>
            <label className='block text-xs'>
              <span className='mb-1 block font-medium'>Value</span>
              <textarea className='field font-mono' rows={3} autoComplete='off' spellCheck={false} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} aria-label='Variable value' />
            </label>
            <div>
              <span className='mb-1 block text-xs font-medium'>Visibility</span>
              <Seg<VarType>
                value={form.type}
                onChange={(t) => {
                  setTypeTouched(true);
                  setForm({ ...form, type: t });
                }}
                options={[{ id: 'plain', label: 'Plain (visible)' }, { id: 'sensitive', label: 'Sensitive (hidden)' }]}
              />
            </div>
            <label className='flex items-center gap-2 text-xs'>
              <input type='checkbox' checked={form.redeploy} onChange={(e) => setForm({ ...form, redeploy: e.target.checked })} /> Redeploy now so it goes live
            </label>
            {formError && <p className='text-xs' style={{ color: 'var(--bad)' }} role='alert'>{formError}</p>}
            <div className='grid grid-cols-2 gap-3'>
              <button className='ghost-btn rounded-xl py-3 text-[15px]' onClick={() => setAdding(false)}>Cancel</button>
              <button className='neon-btn rounded-xl py-3 text-[15px]' disabled={busy || !form.key.trim() || !form.value.trim()} onClick={() => void add()}>
                {busy ? 'Saving...' : 'Save to Vercel'}
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {edit && (
        <Dialog title={'Edit ' + edit.v.key} onClose={() => setEdit(null)}>
          <div className='space-y-3'>
            <label className='block text-xs'>
              <span className='mb-1 block font-medium'>New value</span>
              <textarea
                className='field font-mono'
                rows={3}
                autoComplete='off'
                spellCheck={false}
                placeholder={edit.v.value === null ? 'Enter the new value' : ''}
                value={edit.value}
                onChange={(e) => setEdit({ ...edit, value: e.target.value })}
                aria-label='New value'
              />
            </label>
            <div>
              <span className='mb-1 block text-xs font-medium'>Visibility</span>
              <Seg<VarType> value={edit.type} onChange={(t) => setEdit({ ...edit, type: t })} options={[{ id: 'plain', label: 'Plain (visible)' }, { id: 'sensitive', label: 'Sensitive (hidden)' }]} />
            </div>
            <label className='flex items-center gap-2 text-xs'>
              <input type='checkbox' checked={edit.redeploy} onChange={(e) => setEdit({ ...edit, redeploy: e.target.checked })} /> Redeploy now so it goes live
            </label>
            <div className='grid grid-cols-2 gap-3'>
              <button className='ghost-btn rounded-xl py-3 text-[15px]' onClick={() => setEdit(null)}>Cancel</button>
              <button
                className='neon-btn rounded-xl py-3 text-[15px]'
                disabled={busy || !edit.value.trim()}
                onClick={async () => {
                  const ok = await mutate('POST', { key: edit.v.key, value: edit.value, type: edit.type, redeploy: edit.redeploy }, 'Updated ' + edit.v.key + ' in Vercel.');
                  if (ok) setEdit(null);
                }}
              >
                {busy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {del && (
        <Dialog title={'Delete ' + del.v.key + '?'} onClose={() => setDel(null)}>
          <p className='mb-3 text-sm text-[color:var(--muted)]'>It is removed from your Vercel project. The running app keeps using the old value until the next deploy.</p>
          <label className='mb-3 flex items-center gap-2 text-xs'>
            <input type='checkbox' checked={del.redeploy} onChange={(e) => setDel({ ...del, redeploy: e.target.checked })} /> Redeploy now
          </label>
          <div className='grid grid-cols-2 gap-3'>
            <button className='ghost-btn rounded-xl py-3 text-[15px]' onClick={() => setDel(null)}>Cancel</button>
            <button
              className='rounded-xl py-3 text-[15px] font-medium'
              style={{ background: 'var(--bad)', color: '#fff' }}
              disabled={busy}
              onClick={async () => {
                const ok = await mutate('DELETE', { key: del.v.key, redeploy: del.redeploy }, 'Deleted ' + del.v.key + ' from Vercel.', 'Deleting ' + del.v.key + ' can lock you out of the app or stop it from working.');
                if (ok) setDel(null);
              }}
            >
              {busy ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </Dialog>
      )}

      {confirmDanger && (
        <Dialog title='Are you sure?' onClose={() => setConfirmDanger(null)}>
          <p className='mb-4 text-sm'>{confirmDanger.text}</p>
          <div className='grid grid-cols-2 gap-3'>
            <button className='ghost-btn rounded-xl py-3 text-[15px]' onClick={() => setConfirmDanger(null)}>Cancel</button>
            <button className='rounded-xl py-3 text-[15px] font-medium' style={{ background: 'var(--bad)', color: '#fff' }} onClick={() => void confirmDanger.run()}>Yes, continue</button>
          </div>
        </Dialog>
      )}
    </SubPage>
  );
}
