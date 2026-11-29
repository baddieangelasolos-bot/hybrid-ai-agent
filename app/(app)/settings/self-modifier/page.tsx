'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useApp } from '@/components/AppProviders';
import { Icon } from '@/components/Icons';
import { Row, Section, SubPage } from '@/components/SettingsUI';
import { apiRequest } from '@/lib/api';

interface Status {
  githubTokenSet: boolean;
  vercelTokenSet: boolean;
  repo: string | null;
  repoSource: 'vercel-git' | 'SELFMOD_GITHUB_REPO' | null;
  repoConflict: string | null;
  branch: string;
  projectId: string | null;
  ready: boolean;
  missing: string[];
}

interface StatusResp {
  ok: boolean;
  status: Status;
  saved: string[] | null;
  canManage: boolean;
}

interface TestResp {
  ok: boolean;
  github: { ok: boolean; detail: string };
  vercel: { ok: boolean; detail: string };
}

function Pill({ tone, children }: { tone: 'good' | 'warn' | 'bad' | 'mute'; children: ReactNode }) {
  const map = {
    good: { background: 'rgba(52,211,153,0.14)', color: '#6ee7b7' },
    warn: { background: 'rgba(251,191,36,0.14)', color: '#fcd34d' },
    bad: { background: 'color-mix(in srgb, var(--bad) 16%, transparent)', color: 'var(--bad)' },
    mute: { background: 'var(--surface-2)', color: 'var(--muted)' },
  }[tone];
  return <span className='inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs' style={map}>{children}</span>;
}

export default function SelfModifierPage() {
  const { notify } = useApp();
  const [data, setData] = useState<StatusResp | null>(null);
  const [error, setError] = useState('');
  const [github, setGithub] = useState('');
  const [vercel, setVercel] = useState('');
  const [repo, setRepo] = useState('');
  const [redeploy, setRedeploy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<TestResp | null>(null);
  const [formError, setFormError] = useState('');
  const [confirmOff, setConfirmOff] = useState(false);

  const load = useCallback(async () => {
    const r = await apiRequest<StatusResp>('/api/selfmod');
    if (r.ok && r.data) {
      setData(r.data);
      setError('');
    } else setError(r.message || 'Could not load the status.');
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(t);
  }, [load]);

  const st = data?.status;
  const savedNames = data?.saved ?? [];
  const savedNotLive = !st?.ready && (savedNames.includes('SELFMOD_GITHUB_TOKEN') || savedNames.includes('SELFMOD_VERCEL_TOKEN'));

  async function save() {
    setFormError('');
    setBusy(true);
    const body: Record<string, unknown> = { redeploy };
    if (github.trim()) body.githubToken = github.trim();
    if (vercel.trim()) body.vercelToken = vercel.trim();
    if (repo.trim()) body.repo = repo.trim();
    const r = await apiRequest<{ redeploy?: { ok: boolean; detail: string } | null }>('/api/selfmod', { method: 'POST', body });
    setBusy(false);
    if (!r.ok) {
      setFormError(r.message);
      return;
    }
    setGithub('');
    setVercel('');
    setRepo('');
    setTest(null);
    const dep = r.data?.redeploy;
    notify('Saved to Vercel as hidden variables.' + (dep ? (dep.ok ? ' Redeploy started, it takes about a minute.' : ' Redeploy failed: ' + dep.detail) : ' Redeploy to make it live.'));
    void load();
  }

  async function runTest() {
    setBusy(true);
    setTest(null);
    const r = await apiRequest<TestResp>('/api/selfmod', { method: 'POST', body: { action: 'test' } });
    setBusy(false);
    if (r.data && 'github' in r.data) setTest(r.data);
    else notify(r.message);
  }

  async function disconnect() {
    setConfirmOff(false);
    setBusy(true);
    const r = await apiRequest<{ redeploy?: { ok: boolean } | null }>('/api/selfmod', { method: 'DELETE', body: { redeploy: true } });
    setBusy(false);
    setTest(null);
    notify(r.ok ? 'Self-Modifier disconnected. Both tokens were removed from Vercel; a redeploy was started.' : r.message);
    void load();
  }

  const canManage = data?.canManage ?? false;
  const haveBoth = Boolean(github.trim() && vercel.trim());

  return (
    <SubPage title='Self-Modifier connection' subtitle='Its own tokens, pinned to this app only'>
      <p className='mb-4 rounded-xl p-3 text-[13px] leading-snug text-[color:var(--muted)]' style={{ background: 'var(--surface-2)' }}>
        The Self-Modifier agent changes this app&apos;s own code. It uses <b>its own</b> GitHub and Vercel tokens, never the ones from Connectors, and it is pinned to this app&apos;s repository and Vercel project. It cannot push anywhere else, and every push or redeploy still asks for your Approve.
      </p>
      {error && <p className='mb-3 rounded-xl p-3 text-sm' style={{ color: 'var(--bad)', background: 'color-mix(in srgb, var(--bad) 12%, transparent)' }}>{error}</p>}

      <Section title='Status'>
        <Row label='Connection' hint={st?.ready ? 'Ready to propose and push changes (with your approval).' : savedNotLive ? 'Saved in Vercel. Waiting for the redeploy to finish.' : 'Not connected yet.'}>
          {st && (st.ready ? <Pill tone='good'><Icon name='check' size={12} /> Ready</Pill> : savedNotLive ? <Pill tone='warn'>Waiting for redeploy</Pill> : <Pill tone='mute'>Not connected</Pill>)}
        </Row>
        <Row label='Pinned repository' hint={st?.repoSource === 'vercel-git' ? 'Taken from Vercel, cannot be changed.' : st?.repoSource === 'SELFMOD_GITHUB_REPO' ? 'Entered by you.' : 'Not known yet. Enter it below.'}>
          <code className='text-xs'>{st?.repo ?? 'unknown'}</code>
        </Row>
        <Row label='Pinned Vercel project' hint='The project this app is running in.'>
          <code className='text-xs'>{st?.projectId ?? 'unknown'}</code>
        </Row>
        <Row label='GitHub token'>{st && (st.githubTokenSet ? <Pill tone='good'>Set</Pill> : <Pill tone='mute'>Missing</Pill>)}</Row>
        <Row label='Vercel token'>{st && (st.vercelTokenSet ? <Pill tone='good'>Set</Pill> : <Pill tone='mute'>Missing</Pill>)}</Row>
        {st?.repoConflict && (
          <div className='p-3.5 text-xs' style={{ color: '#fcd34d' }}>
            SELFMOD_GITHUB_REPO is set to {st.repoConflict}, which is not this app&apos;s repository. It is ignored; the pinned repository above is used.
          </div>
        )}
      </Section>

      <Section title={st?.githubTokenSet || st?.vercelTokenSet ? 'Replace the tokens' : 'Connect'}>
        {!canManage && (
          <div className='p-3.5 text-xs text-[color:var(--muted)]'>
            The app cannot save these for you because VERCEL_TOKEN is not set. Add SELFMOD_GITHUB_TOKEN and SELFMOD_VERCEL_TOKEN in your Vercel project by hand, then redeploy.
          </div>
        )}
        <label className='block p-3.5'>
          <span className='mb-1.5 block text-[13px] font-medium text-[color:var(--muted)]'>GitHub token (only for {st?.repo ?? 'this repository'})</span>
          <input className='field font-mono' type='password' autoComplete='off' spellCheck={false} placeholder='github_pat_...' value={github} onChange={(e) => setGithub(e.target.value)} aria-label='GitHub token' disabled={!canManage} />
        </label>
        <label className='block p-3.5'>
          <span className='mb-1.5 block text-[13px] font-medium text-[color:var(--muted)]'>Vercel token</span>
          <input className='field font-mono' type='password' autoComplete='off' spellCheck={false} placeholder='Vercel access token' value={vercel} onChange={(e) => setVercel(e.target.value)} aria-label='Vercel token' disabled={!canManage} />
        </label>
        {st && st.repoSource !== 'vercel-git' && (
          <label className='block p-3.5'>
            <span className='mb-1.5 block text-[13px] font-medium text-[color:var(--muted)]'>This app&apos;s repository (owner/name)</span>
            <input className='field font-mono' autoComplete='off' spellCheck={false} placeholder='your-name/hybrid-ai-agent' value={repo} onChange={(e) => setRepo(e.target.value)} aria-label='Repository' disabled={!canManage} />
          </label>
        )}
        <div className='space-y-3 p-3.5'>
          <label className='flex items-center gap-2 text-xs'>
            <input type='checkbox' checked={redeploy} onChange={(e) => setRedeploy(e.target.checked)} /> Redeploy automatically so it goes live
          </label>
          {formError && <p className='text-xs' style={{ color: 'var(--bad)' }} role='alert'>{formError}</p>}
          <button className='neon-btn w-full rounded-xl py-3 text-[15px]' disabled={busy || !canManage || !(github.trim() || vercel.trim() || repo.trim())} onClick={() => void save()}>
            {busy ? 'Working...' : haveBoth || github.trim() || vercel.trim() ? 'Save to Vercel' : 'Save'}
          </button>
        </div>
      </Section>

      <Section title='Check and manage'>
        <div className='space-y-3 p-3.5'>
          <button className='ghost-btn flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[15px]' disabled={busy || !st?.ready} onClick={() => void runTest()}>
            <Icon name='activity' size={16} /> Test connection
          </button>
          {!st?.ready && <p className='text-xs text-[color:var(--muted)]'>The test works once both tokens are live (after the redeploy).</p>}
          {test && (
            <div className='space-y-2 text-sm' aria-live='polite'>
              {([['GitHub', test.github], ['Vercel', test.vercel]] as const).map(([name, r]) => (
                <div key={name} className='flex items-start gap-2 rounded-xl p-2.5' style={{ background: r.ok ? 'rgba(52,211,153,0.08)' : 'color-mix(in srgb, var(--bad) 10%, transparent)' }}>
                  <span className='mt-0.5 flex-none' style={{ color: r.ok ? '#6ee7b7' : 'var(--bad)' }}><Icon name={r.ok ? 'check' : 'alert'} size={15} /></span>
                  <span><b>{name}:</b> {r.detail}</span>
                </div>
              ))}
            </div>
          )}
          <button
            className='flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-medium'
            style={confirmOff ? { background: 'var(--bad)', color: '#fff' } : { border: '1px solid var(--line)', color: 'var(--bad)' }}
            disabled={busy || !canManage || !(st?.githubTokenSet || st?.vercelTokenSet || savedNames.length > 0)}
            onClick={() => (confirmOff ? void disconnect() : (setConfirmOff(true), window.setTimeout(() => setConfirmOff(false), 3500)))}
          >
            <Icon name='trash' size={16} /> {confirmOff ? 'Tap again to disconnect' : 'Disconnect (remove both tokens)'}
          </button>
        </div>
      </Section>

      <details className='card mb-6 p-3.5 text-sm'>
        <summary className='cursor-pointer select-none text-[15px] font-medium'>How to create the two tokens</summary>
        <ol className='mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-snug text-[color:var(--muted)]'>
          <li>GitHub: Settings, Developer settings, Personal access tokens, <b>Fine-grained tokens</b>, Generate new token.</li>
          <li>Repository access: choose <b>Only select repositories</b> and pick only {st?.repo ?? 'this app\'s repository'}.</li>
          <li>Permissions: <b>Contents: Read and write</b> and Metadata: Read. Nothing else. Copy the token.</li>
          <li>Vercel: Settings, Tokens, Create token (same team as this project). Copy it.</li>
          <li>Paste both above and tap Save. After the redeploy, tap Test connection.</li>
        </ol>
      </details>
    </SubPage>
  );
}
