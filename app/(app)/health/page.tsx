'use client';

import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { Toggle } from '@/components/SettingsUI';
import LocalBrainCard from '@/components/LocalBrainCard';
import { Icon } from '@/components/Icons';
import { Chevron, Collapse } from '@/components/Collapse';
import { apiRequest } from '@/lib/api';
import { AGENTS, effectiveChain } from '@/lib/agents';
import { MODELS, MODEL_BY_KEY, type ModelDef, PROVIDER_LABEL, SPECIAL_MODELS, type Provider } from '@/lib/models';
import { STATE_COLOR, STATE_LABEL, ago, formatReset, useModelHealth, type ModelStatus } from '@/lib/useHealth';

function StateChip({ s }: { s: ModelStatus }) {
  return (
    <span className='chip' style={{ color: STATE_COLOR[s.state], borderColor: 'color-mix(in srgb, ' + STATE_COLOR[s.state] + ' 40%, transparent)', background: 'color-mix(in srgb, ' + STATE_COLOR[s.state] + ' 10%, transparent)' }}>
      <span className='h-1.5 w-1.5 rounded-full' style={{ background: 'currentColor' }} />
      {STATE_LABEL[s.state]}
      {s.until > Date.now() && (s.state === 'exhausted' || s.state === 'busy') ? ' · back in ' + formatReset(s.until) : ''}
    </span>
  );
}


function ModelCard({ m, s, testing, onTest }: { m: ModelDef; s: ModelStatus; testing: string | null; onTest: (key: string) => void }) {
  return (
    <div className='px-3.5 py-3'>
      <div className='flex items-center justify-between gap-3'>
        <div className='min-w-0'>
          <div className='truncate text-[14.5px] font-medium'>{m.label}</div>
          <div className='truncate font-mono text-[11px] text-[color:var(--muted)]'>{m.id}</div>
        </div>
        <StateChip s={s} />
      </div>
      <div className='mt-1.5 flex flex-wrap items-center gap-1'>
        <span className='chip'>{m.tier}</span>
        {m.vision && <span className='chip'>images</span>}
        {m.docs && <span className='chip'>PDF / audio</span>}
        {m.tools && <span className='chip'>tools</span>}
        <span className='chip'>{m.ctx >= 1_000_000 ? '1M' : Math.round(m.ctx / 1000) + 'K'} context</span>
      </div>
      {s.detail && s.state !== 'ready' && <p className='mt-1.5 text-xs text-[color:var(--muted)]'>{s.detail}</p>}
      {s.rate?.remReq !== undefined && (
        <p className='mt-1 text-xs' style={{ color: 'var(--good)' }}>
          {s.rate.remReq.toLocaleString()}{s.rate.limReq ? ' / ' + s.rate.limReq.toLocaleString() : ''} requests left today, seen {ago(s.rate.at)}
        </p>
      )}
      <div className='mt-1.5 flex items-center justify-between gap-2'>
        <span className='min-w-0 truncate text-[11px] text-[color:var(--muted)]'>{m.free}</span>
        {(s.state === 'ready' || s.state === 'unknown' || s.state === 'busy') && (
          <button className='ghost-btn flex-none rounded-lg px-2.5 py-1 text-xs' disabled={testing !== null} onClick={() => onTest(m.key)}>
            {testing === m.key ? 'Testing...' : 'Test (1 request)'}
          </button>
        )}
      </div>
    </div>
  );
}

/** A titled section that folds away, so the page is short by default. */
function Fold({ title, hint, open, onToggle, children }: { title: string; hint?: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section className='mt-6'>
      <button className='fold-head' onClick={onToggle} aria-expanded={open}>
        <span className='text-[13px] font-semibold'>{title}</span>
        <span className='flex items-center gap-2 text-xs text-[color:var(--muted)]'>{hint}<Chevron open={open} /></span>
      </button>
      <Collapse open={open}><div className='card mt-2 divide-y divide-[color:var(--line)]'>{children}</div></Collapse>
    </section>
  );
}

const PROVIDERS: Provider[] = ['gemini', 'groq', 'mistral', 'sambanova', 'deepseek', 'kilo', 'openrouter', 'experimental', 'nvidia'];
const OPTIONAL = new Set<string>(['openrouter', 'kilo', 'mistral', 'sambanova', 'deepseek', 'experimental', 'nvidia']);

export default function HealthPage() {
  const { notify, settings, setSetting } = useApp();
  const off = new Set<string>(settings.disabledProviders);
  const setProviderOn = (id: string, on: boolean) => setSetting('disabledProviders', on ? settings.disabledProviders.filter((x) => x !== id) : [...new Set([...settings.disabledProviders, id])]);
  const { data: fetched, services, loading, error, refresh } = useModelHealth();
  // Result of a failed Test, kept here because the next refresh may be answered by another server that has not learned the failure yet.
  const [failed, setFailed] = useState<Record<string, ModelStatus>>({});
  const data = useMemo(() => (fetched ? { ...fetched, models: { ...fetched.models, ...failed } } : fetched), [fetched, failed]);
  const [, tick] = useState(0);
  const [testing, setTesting] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [prov, setProv] = useState<string | null>(null);
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const fold = (k: string) => ({ open: !!folds[k], onToggle: () => setFolds((f) => ({ ...f, [k]: !f[k] })) });

  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 15000);
    return () => window.clearInterval(t);
  }, []);

  async function test(key: string) {
    const m = MODEL_BY_KEY[key];
    if (!window.confirm('Send one tiny test request to ' + m.label + '? It uses 1 request of its free quota.')) return;
    setTesting(key);
    const r = await apiRequest<{ ok?: boolean; kind?: string; until?: number; message?: string }>('/api/health/models', { method: 'POST', body: { probe: key } });
    setTesting(null);
    const probeOk = r.ok && r.data?.ok !== false;
    notify(r.ok ? m.label + ': ' + (r.data?.message ?? 'ok') : m.label + ': ' + r.message);
    if (probeOk) setFailed((f) => { const n = { ...f }; delete n[key]; return n; });
    else if (r.ok && r.data) {
      const kind = r.data.kind;
      const state: ModelStatus['state'] = kind === 'billing' ? 'no-credit' : kind === 'auth' ? 'bad-key' : kind === 'model' ? 'missing' : kind === 'quota' ? 'busy' : 'busy';
      setFailed((f) => ({ ...f, [key]: { state, detail: r.data?.message ?? 'The test failed.', until: r.data?.until ?? 0 } }));
    }
    void refresh(false);
  }

  const states = data ? Object.entries(data.models).filter(([k]) => !off.has(k.split(':')[0])).map(([, v]) => v) : [];
  const ready = states.filter((s) => s.state === 'ready').length;
  const out = states.filter((s) => s.state === 'exhausted' || s.state === 'busy').length;
  const attention = states.filter((s) => ['missing', 'bad-key', 'no-credit', 'unknown'].includes(s.state)).length;

  return (
    <PageScroll
      title='Model health'
      subtitle={data ? 'Updated ' + ago(data.at) + ' · refreshes automatically' : 'Checking...'}
      actions={
        <button className='icon-btn' aria-label='Refresh' onClick={() => void refresh()}>
          <span className={loading ? 'animate-spin' : ''}><Icon name='refresh' size={20} /></span>
        </button>
      }
    >
      <details className='card mb-4 p-3.5 text-[13px] leading-snug text-[color:var(--muted)]'>
        <summary className='flex cursor-pointer list-none items-center gap-3'>
          <span style={{ color: 'var(--good)' }}><Icon name='shield' size={17} /></span>
          <span><b className='text-[color:var(--ink)]'>Free check.</b> Uses no prompts and no tokens. Tap for details.</span>
        </summary>
        <p className='mt-3'>
          This page reads only the providers&apos; free model lists plus what the app learned from your real chats, so it can never use up your quota. Providers do not publish a live &ldquo;remaining quota&rdquo; number: a model shows <i>Out of quota</i> after it really refused a request (with the exact time it comes back), and Groq also reports its own remaining count after each answer. Use <b>Test</b> on a model only if you want to spend one request to confirm it.
        </p>
      </details>

      {error && <div className='card mb-4 p-3.5 text-sm' style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }}>{error}</div>}

      {!data ? (
        <div className='flex flex-col gap-3'>{[0, 1, 2].map((i) => <div key={i} className='skeleton h-24' />)}</div>
      ) : (
        <>
          <div className='card mb-5 grid grid-cols-3 divide-x divide-[color:var(--line)]'>
            {[
              { n: ready, label: 'Ready', c: 'var(--good)' },
              { n: out, label: 'Out of quota', c: 'var(--bad)' },
              { n: attention, label: 'Need attention', c: 'var(--warn)' },
            ].map((t) => (
              <div key={t.label} className='px-3 py-2.5'>
                <div className='text-[22px] font-semibold leading-none tabular-nums' style={{ color: t.c }}>{t.n}</div>
                <div className='mt-1 text-[11.5px] text-[color:var(--muted)]'>{t.label}</div>
              </div>
            ))}
          </div>

          <LocalBrainCard />
          <h2 className='mb-2 mt-6 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>Providers and their models</h2>
          <div className='card stagger divide-y divide-[color:var(--line)]'>
            {PROVIDERS.map((id, i) => {
              const p = data.providers.find((x) => x.id === id);
              const list = MODELS.filter((m) => m.provider === id && data.models[m.key]);
              if (!p || list.length === 0) return null;
              const isOpen = prov === id;
              const isOff = off.has(id);
              const nReady = list.filter((m) => data.models[m.key].state === 'ready').length;
              const dot = isOff ? 'var(--muted)' : !p.configured ? (OPTIONAL.has(p.id) ? 'var(--muted)' : 'var(--bad)') : p.status === 'ok' ? 'var(--good)' : p.status === 'error' ? 'var(--warn)' : 'var(--bad)';
              return (
                <div key={id} style={{ ['--i' as string]: i }}>
                  <div className='flex items-center'>
                  <button className='prov-row min-w-0 flex-1' onClick={() => setProv(isOpen ? null : id)} aria-expanded={isOpen}>
                    <span className='h-2.5 w-2.5 flex-none rounded-full' style={{ background: dot, boxShadow: !isOff && p.configured && p.status === 'ok' ? '0 0 10px ' + dot : undefined }} />
                    <span className='min-w-0 flex-1 text-left'>
                      <span className='block text-[15px] font-medium'>{PROVIDER_LABEL[id]}</span>
                      <span className='line-clamp-2 block text-xs text-[color:var(--muted)]'>
                        {isOff ? 'Switched off · EDITH will not use it' : !p.configured ? (OPTIONAL.has(p.id) ? 'Not switched on · add ' + p.env : p.env + ' is not set in Vercel') : p.status === 'ok' ? nReady + ' of ' + list.length + ' models ready' : p.detail}
                      </span>
                    </span>
                    <span className='chip'>{list.length} models</span>
                    <span className='text-[color:var(--muted)]'><Chevron open={isOpen} /></span>
                  </button>
                  <div className='flex-none pr-3.5'><Toggle on={!isOff} onChange={(v) => setProviderOn(id, v)} label={(isOff ? 'Switch on ' : 'Switch off ') + PROVIDER_LABEL[id]} /></div>
                  </div>
                  <Collapse open={isOpen}>
                    {isOff ? (
                      <div className='border-t border-[color:var(--line)] bg-[color:var(--bg-2)]'>
                        <p className='px-3.5 py-3 text-[13px] leading-snug text-[color:var(--muted)]'>{PROVIDER_LABEL[id]} is switched off, so chats never use its {list.length} models. Turn it on with the switch to use them again.</p>
                      </div>
                    ) : !p.configured ? (
                      <div className='border-t border-[color:var(--line)] bg-[color:var(--bg-2)]'>
                        <p className='px-3.5 pt-3 text-[13px] leading-snug text-[color:var(--muted)]'>Add <code>{p.env}</code> in Vercel to use these models.</p>
                        <ul className='px-3.5 pb-3 pt-1'>
                          {list.map((m) => (
                            <li key={m.key} className='flex items-center justify-between gap-3 py-1.5'>
                              <span className='truncate text-sm'>{m.label}</span>
                              <span className='flex-none text-[11px] text-[color:var(--muted)]'>{m.tier}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div className='divide-y divide-[color:var(--line)] border-t border-[color:var(--line)] bg-[color:var(--bg-2)]'>
                        {list.map((m) => <ModelCard key={m.key} m={m} s={data.models[m.key]} testing={testing} onTest={(k) => void test(k)} />)}
                      </div>
                    )}
                  </Collapse>
                </div>
              );
            })}
          </div>

          <h2 className='mb-2 mt-6 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>Model order: who answers right now</h2>
          <div className='card divide-y divide-[color:var(--line)]'>
            {(['auto'] as const).map((id) => {
              const a = AGENTS[id];
              const first = effectiveChain(id, settings.chains[id]).find((k) => !off.has(k.split(':')[0]) && ['ready', 'unknown'].includes(data.models[k]?.state ?? 'missing'));
              const expanded = open === id;
              return (
                <div key={id}>
                  <button className='flex w-full items-center gap-3 p-3.5 text-left' onClick={() => setOpen(expanded ? null : id)}>
                    <span className='grid h-9 w-9 flex-none place-items-center rounded-xl text-white' style={{ background: a.hue }}><Icon name={a.icon} size={17} /></span>
                    <span className='min-w-0 flex-1'>
                      <span className='block text-[15px] font-medium'>{a.name}</span>
                      <span className='block truncate text-xs' style={{ color: first ? 'var(--muted)' : 'var(--bad)' }}>{first ? 'Now: ' + MODEL_BY_KEY[first].label + (first === a.chain[0] ? ' (primary)' : ' (fallback)') : 'No model available'}</span>
                    </span>
                    <span style={{ transform: expanded ? 'rotate(90deg)' : undefined, transition: 'transform .2s' }}><Icon name='right' size={16} /></span>
                  </button>
                  {expanded && (
                    <ol className='fade-up px-3.5 pb-3.5'>
                      {effectiveChain(id, settings.chains[id]).map((k, i, order) => {
                        const m = MODEL_BY_KEY[k];
                        const s = data.models[k];
                        return (
                          <li key={k} className='flex items-center gap-2.5 py-1.5 text-sm'>
                            <span className='w-5 text-right font-mono text-xs text-[color:var(--muted)]'>{i + 1}</span>
                            <span className='min-w-0 flex-1 truncate'>{m.label} <span className='text-xs text-[color:var(--muted)]'>{PROVIDER_LABEL[m.provider]}</span></span>
                            {s && <StateChip s={s} />}
                            <button type='button' className='chip' disabled={i === 0} aria-label={'Move ' + m.label + ' up'} onClick={() => { const next = [...order]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; setSetting('chains', { ...settings.chains, [id]: next }); }}>↑</button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>

          <Fold title='Helper models (speech, safety)' hint={SPECIAL_MODELS.length + ' models'} {...fold('helpers')}>
            {SPECIAL_MODELS.map((m) => {
              const s = data.special[m.id];
              return (
                <div key={m.id} className='flex items-center gap-3 p-3.5'>
                  <div className='min-w-0 flex-1'>
                    <div className='text-sm font-medium'>{m.label}</div>
                    <div className='truncate text-xs text-[color:var(--muted)]'>{m.role}</div>
                  </div>
                  {s && <StateChip s={s} />}
                </div>
              );
            })}
          </Fold>

          <Fold title='Image generators (tried in this order)' hint={data.image.filter((g) => g.configured).length + ' of ' + data.image.length + ' set'} {...fold('images')}>
            {data.image.map((g, i) => (
              <div key={g.id} className='flex items-center gap-3 p-3.5'>
                <span className='w-5 text-right font-mono text-xs text-[color:var(--muted)]'>{i + 1}</span>
                <div className='min-w-0 flex-1'>
                  <div className='text-sm font-medium'>{g.label} · {g.model}</div>
                  <div className='truncate text-xs text-[color:var(--muted)]'>{g.configured ? g.note : 'Needs ' + g.env.join(' + ')}</div>
                </div>
                <span className='chip' style={{ color: g.configured ? 'var(--good)' : 'var(--muted)' }}>{g.configured ? 'Configured' : 'Not set'}</span>
              </div>
            ))}
          </Fold>

          {services && (
            <>
              <Fold title='Connected services' hint={services.filter((c) => c.status === 'ok').length + ' of ' + services.length + ' ok'} {...fold('services')}>
                {services.map((c) => (
                  <div key={c.id} className='flex items-start gap-3 p-3.5'>
                    <span className='mt-1.5 h-2.5 w-2.5 flex-none rounded-full' style={{ background: c.status === 'ok' ? 'var(--good)' : c.status === 'warn' ? 'var(--warn)' : c.status === 'fail' ? 'var(--bad)' : 'var(--muted)' }} />
                    <div className='min-w-0'>
                      <div className='text-sm font-medium'>{c.name}</div>
                      <div className='text-xs text-[color:var(--muted)]'>{c.detail}</div>
                    </div>
                  </div>
                ))}
              </Fold>
            </>
          )}
        </>
      )}
    </PageScroll>
  );
}
