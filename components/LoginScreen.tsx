'use client';

import { useState, type FormEvent } from 'react';
import { apiRequest } from '@/lib/api';
import Logo from './Logo';

/* -------------------------------------------------------------------------- */
/*                                login + splash                              */
/* -------------------------------------------------------------------------- */

export function Splash() {
  return (
    <div className='grid h-[100dvh] place-items-center'>
      <div className='fade-up flex flex-col items-center gap-4'>
        <Logo size={72} />
        <div className='skeleton h-3 w-28' />
      </div>
    </div>
  );
}

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    const r = await apiRequest<{ authed?: boolean }>('/api/auth', { method: 'POST', body: { password } });
    setBusy(false);
    if (r.ok) onLoggedIn();
    else setError(r.message || 'Wrong password.');
  }

  return (
    <div className='safe-top safe-bottom grid min-h-[100dvh] place-items-center px-5'>
      <form onSubmit={submit} className='card fade-up w-full max-w-[380px] p-7' style={{ boxShadow: 'var(--shadow)' }}>
        <div className='mb-7 flex flex-col items-center text-center'>
          <span className='hero-mark'><Logo size={76} /></span>
          <h1 className='display mt-6 text-[30px] font-semibold leading-none'>EDITH</h1>
          <p className='mt-2 text-sm text-[color:var(--muted)]'>Your private team of AI agents</p>
        </div>
        <input className='field' type='password' autoComplete='current-password' placeholder='Password' value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        {error && <p className='mt-3 text-sm text-[color:var(--bad)]'>{error}</p>}
        <button className='neon-btn mt-4 w-full rounded-xl py-3 text-[15px]' disabled={busy || !password}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}

