'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { MAX_LOCAL_MODELS, validLocalModelName } from '@/lib/localbrain';
import { useApp } from './AppProviders';
import { Toggle } from './SettingsUI';

interface Status {
  configured: boolean;
  online: boolean;
  models: string[];
  reason?: string;
}

/** Local Brain: on/off switch, status of your computer's endpoint, and the local models EDITH asks first. */
export default function LocalBrainCard() {
  const { settings, setSetting, openConnectors } = useApp();
  const lb = settings.localBrain;
  const [status, setStatus] = useState<Status | null>(null);
  const [name, setName] = useState('');

  const check = useCallback(async () => {
    const r = await apiRequest<Status>('/api/health/local');
    setStatus(r.ok && r.data ? r.data : { configured: false, online: false, models: [], reason: 'Could not check.' });
  }, []);
  useEffect(() => {
    if (lb.enabled) void check();
  }, [lb.enabled, check]);

  const set = (patch: Partial<typeof lb>) => setSetting('localBrain', { ...lb, ...patch });
  const add = (n: string) => {
    const v = n.trim();
    if (!validLocalModelName(v) || lb.models.includes(v) || lb.models.length >= MAX_LOCAL_MODELS) return;
    set({ models: [...lb.models, v] });
    setName('');
  };

  const line = !lb.enabled
    ? 'Off: EDITH never contacts your computer and goes straight to the cloud models.'
    : !status
      ? 'Checking your computer...'
      : !status.configured
        ? 'On, but no address is set yet. Add the tunnel address in Connectors.'
        : status.online
          ? 'Online. EDITH asks your local models first and uses the cloud models only if they fail.'
          : (status.reason ?? 'Offline.') + ' EDITH uses the cloud models for now.';

  return (
    <section className='surface mt-4 rounded-2xl border border-[color:var(--line)] p-3.5' aria-label='Local Brain'>
      <div className='flex items-center justify-between gap-3'>
        <div className='min-w-0'>
          <h2 className='text-sm font-medium'>Local Brain</h2>
          <p className='text-xs text-[color:var(--muted)]'>An AI model on your own computer (for example Ollama), asked first.</p>
        </div>
        <Toggle on={lb.enabled} onChange={(v) => set({ enabled: v })} label='Local Brain' />
      </div>
      <p className='mt-2 text-xs leading-snug text-[color:var(--muted)]' role='status'>{line}</p>
      {lb.enabled && (
        <div className='mt-3 space-y-2.5'>
          {status && !status.configured && (
            <button type='button' className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={() => openConnectors()}>Open Connectors</button>
          )}
          <div className='flex flex-wrap gap-1.5'>
            {lb.models.length === 0 && <span className='text-xs text-[color:var(--muted)]'>No local model added yet.</span>}
            {lb.models.map((m) => (
              <span key={m} className='inline-flex items-center gap-1 rounded-full border border-[color:var(--line)] px-2.5 py-1 font-mono text-[11px]'>
                {m}
                <button type='button' aria-label={'Remove ' + m} className='text-[color:var(--muted)]' onClick={() => set({ models: lb.models.filter((x) => x !== m) })}>×</button>
              </span>
            ))}
          </div>
          {status?.online && status.models.filter((m) => !lb.models.includes(m)).length > 0 && (
            <div className='flex flex-wrap items-center gap-1.5'>
              <span className='text-[11px] text-[color:var(--muted)]'>Found on your computer:</span>
              {status.models.filter((m) => !lb.models.includes(m)).slice(0, 8).map((m) => (
                <button key={m} type='button' className='ghost-btn rounded-full px-2.5 py-1 font-mono text-[11px]' onClick={() => add(m)}>+ {m}</button>
              ))}
            </div>
          )}
          <form className='flex gap-2' onSubmit={(e) => { e.preventDefault(); add(name); }}>
            <input className='field !py-1.5 text-xs' value={name} onChange={(e) => setName(e.target.value)} placeholder='Model name, e.g. llama3.2:3b' aria-label='Local model name' />
            <button type='submit' className='ghost-btn rounded-lg px-3 text-xs' disabled={!validLocalModelName(name.trim()) || lb.models.length >= MAX_LOCAL_MODELS}>Add</button>
          </form>
          <button type='button' className='text-[11px] text-[color:var(--muted)] underline' onClick={() => void check()}>Check again</button>
        </div>
      )}
    </section>
  );
}
