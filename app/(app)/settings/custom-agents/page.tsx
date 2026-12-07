'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApp, useChatActions, useChatMeta } from '@/components/AppProviders';
import { Icon } from '@/components/Icons';
import Sheet from '@/components/Sheet';
import { Row, Section, Seg, SubPage, Toggle } from '@/components/SettingsUI';
import type { Effort } from '@/lib/agents';
import { CUSTOM_HUES, CUSTOM_ICONS, CUSTOM_TOOLS, resolveAgent, slugify, validateCustomAgent, type CustomAgent, type CustomKey, type CustomTool } from '@/lib/custom';
import { MODELS, MODEL_BY_KEY, PROVIDER_LABEL } from '@/lib/models';

const label = 'mb-1 block text-xs font-medium text-[color:var(--muted)]';
const TOOL_INFO: Record<CustomTool, string> = { web: 'Web search and reading pages', study: 'Quizzes and flashcards', workspace: 'Show code and files', image: 'Image generation', utility: 'Calculator, clock, to-do list, clipboard, notices', files: 'Read and edit files from attached zips', board: 'Read and write the whiteboard', mcp: 'Tools from your own MCP servers' };
const EFFORTS: { id: Effort; label: string }[] = [{ id: 'minimal', label: 'Minimal' }, { id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }];

interface Draft extends Omit<CustomAgent, 'id'> {
  id: CustomKey | null;
}

const blank = (): Draft => ({ id: null, name: '', tagline: '', prompt: '', hue: CUSTOM_HUES[0], icon: 'bot', chain: ['gemini:gemini-3.8-flash', 'groq:openai/gpt-oss-120b'].filter((k) => MODEL_BY_KEY[k]), effort: 'low', tools: [], maxSteps: 1, leadMayUse: false });

export default function CustomAgentsPage() {
  const router = useRouter();
  const { settings, setSetting, notify } = useApp();
  const actions = useChatActions();
  const { agent: current } = useChatMeta();
  const list = settings.customAgents;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const open = (a: CustomAgent) => {
    setProblem(null);
    setDraft({ ...a });
  };

  function commit() {
    if (!draft) return;
    const id = draft.id ?? slugify(draft.name, list.map((a) => a.id));
    const v = validateCustomAgent({ ...draft, id });
    if (!v.ok) return setProblem(v.error);
    if (!draft.id && list.length >= 20) return setProblem('You can have up to 20 custom agents.');
    setSetting('customAgents', draft.id ? list.map((a) => (a.id === id ? v.agent : a)) : [...list, v.agent]);
    notify('Saved ' + v.agent.name);
    setDraft(null);
  }

  function remove(a: CustomAgent) {
    if (confirmDelete !== a.id) return setConfirmDelete(a.id);
    setSetting('customAgents', list.filter((x) => x.id !== a.id));
    if (settings.agent === a.id) setSetting('agent', 'auto');
    if (String(current) === a.id) actions.setAgent('auto' as any);
    setConfirmDelete(null);
    notify('Deleted ' + a.name);
  }

  const move = (i: number, d: -1 | 1) => {
    if (!draft) return;
    const c = [...draft.chain];
    const j = i + d;
    if (j < 0 || j >= c.length) return;
    [c[i], c[j]] = [c[j], c[i]];
    setDraft({ ...draft, chain: c });
  };

  const noTools = draft && draft.tools.length > 0 ? draft.chain.filter((k) => MODEL_BY_KEY[k] && !MODEL_BY_KEY[k].tools).map((k) => MODEL_BY_KEY[k].label) : [];

  return (
    <SubPage title='Your own agents' subtitle='Your instructions, your models, your tools'>
      <Section title={'Your agents (' + list.length + ')'}>
        {list.length === 0 && <div className='card p-4 text-sm text-[color:var(--muted)]'>You have no custom agents yet. Create one for a job you repeat, like a translator, a code reviewer or a study buddy.</div>}
        <div className='flex flex-col gap-2'>
              {list.map((a) => {
            const v = resolveAgent(a.id, list);
            const isCurrent = String(current) === a.id;
            return (
              <div key={a.id} className='card flex items-center gap-3 p-3'>
                <span className='grid h-10 w-10 flex-none place-items-center rounded-xl text-white' style={{ background: v.hue }}><Icon name={v.icon} size={19} /></span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-[15px] font-medium'>{a.name}{isCurrent && <span className='ml-2 text-[11px] text-[color:var(--muted)]'>selected</span>}</span>
                  <span className='block truncate text-xs text-[color:var(--muted)]'>{a.tagline || a.chain.length + ' model' + (a.chain.length === 1 ? '' : 's')}</span>
                </span>
                <button className='btn-ghost !px-2.5 !py-1.5 text-xs' aria-label={'Use ' + a.name} onClick={() => { actions.setAgent(a.id as any); notify(a.name + ' is selected.'); router.push('/'); }}>Use</button>
                <button className='icon-btn !h-8 !w-8' aria-label={'Edit ' + a.name} onClick={() => open(a)}><Icon name='edit' size={15} /></button>
                <button className='icon-btn !h-8 !w-8' aria-label={confirmDelete === a.id ? 'Confirm delete ' + a.name : 'Delete ' + a.name} style={confirmDelete === a.id ? { color: '#f87171' } : undefined} onClick={() => remove(a)}><Icon name='trash' size={15} /></button>
              </div>
            );
          })}
        </div>
        <button className='btn-primary mt-3 inline-flex items-center gap-1.5' onClick={() => { setProblem(null); setDraft(blank()); }}><Icon name='plus' size={15} /> Create agent</button>
      </Section>
      <p className='px-1 text-xs leading-snug text-[color:var(--muted)]'>Your agents run only on the models you pick, in the order you set. They can use web search, quizzes, code display and image tools. They can never use GitHub, Vercel or the Self-Modifier connection.</p>

      {draft && (
        <Sheet title={draft.id ? 'Edit ' + draft.name : 'New agent'} onClose={() => setDraft(null)}>
          <div className='space-y-3'>
            <div>
              <label className={label} htmlFor='ag-name'>Name</label>
              <input id='ag-name' className='field w-full' value={draft.name} maxLength={40} placeholder='Bangla translator' onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div>
              <label className={label} htmlFor='ag-tag'>One-line description</label>
              <input id='ag-tag' className='field w-full' value={draft.tagline} maxLength={140} placeholder='Translates between Bangla and English' onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} />
            </div>
            <div>
              <label className={label} htmlFor='ag-prompt'>Instructions ({draft.prompt.length}/4000)</label>
              <textarea id='ag-prompt' className='field min-h-[130px] w-full' value={draft.prompt} maxLength={4000} placeholder='You translate between Bangla and English. Keep the tone of the original.' onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
            </div>
            <div>
              <span className={label}>Colour</span>
              <div className='flex flex-wrap gap-2'>
                {CUSTOM_HUES.map((h) => <button key={h} aria-label={'Colour ' + h} aria-pressed={draft.hue === h} className='h-8 w-8 rounded-full' style={{ background: h, outline: draft.hue === h ? '2px solid var(--ink)' : 'none', outlineOffset: 2 }} onClick={() => setDraft({ ...draft, hue: h })} />)}
              </div>
            </div>
            <div>
              <span className={label}>Icon</span>
              <div className='flex flex-wrap gap-2'>
                {CUSTOM_ICONS.map((ic) => <button key={ic} aria-label={'Icon ' + ic} aria-pressed={draft.icon === ic} className='grid h-9 w-9 place-items-center rounded-xl text-white' style={{ background: draft.hue, opacity: draft.icon === ic ? 1 : 0.4 }} onClick={() => setDraft({ ...draft, icon: ic })}><Icon name={ic} size={17} /></button>)}
              </div>
            </div>
            <div>
              <span className={label}>Thinking level</span>
              <Seg<Effort> value={draft.effort} options={EFFORTS} onChange={(effort) => setDraft({ ...draft, effort })} />
            </div>
            <div>
              <span className={label}>Tools</span>
              <div className='card divide-y divide-[color:var(--line)]'>
                {CUSTOM_TOOLS.map((t) => (
                  <Row key={t} label={TOOL_INFO[t]}>
                    <Toggle on={draft.tools.includes(t)} onChange={(on) => setDraft({ ...draft, tools: on ? [...draft.tools, t] : draft.tools.filter((x) => x !== t) })} label={TOOL_INFO[t]} />
                  </Row>
                ))}
              </div>
            </div>
            {draft.tools.length > 0 && (
              <div>
                <span className={label}>Max tool steps per reply</span>
                <Seg<string> value={String(draft.maxSteps)} options={['1', '2', '3', '4'].map((n) => ({ id: n, label: n }))} onChange={(n) => setDraft({ ...draft, maxSteps: Number(n) })} />
              </div>
            )}
            <div>
              <span className={label}>Models, tried in this order ({draft.chain.length}/10)</span>
              <div className='card divide-y divide-[color:var(--line)]'>
                {draft.chain.map((k, i) => (
                  <div key={k} className='flex items-center gap-1 py-1.5 pl-3 pr-1.5 text-sm'>
                    <span className='w-5 text-xs text-[color:var(--muted)]'>{i + 1}</span>
                    <span className='min-w-0 flex-1 truncate'>{MODEL_BY_KEY[k]?.label ?? k}<span className='ml-1.5 text-[11px] text-[color:var(--muted)]'>{MODEL_BY_KEY[k] ? PROVIDER_LABEL[MODEL_BY_KEY[k].provider] : ''}</span></span>
                    <button className='icon-btn !h-7 !w-7' aria-label={'Move ' + (MODEL_BY_KEY[k]?.label ?? k) + ' up'} onClick={() => move(i, -1)}><Icon name='up' size={14} /></button>
                    <button className='icon-btn !h-7 !w-7' aria-label={'Move ' + (MODEL_BY_KEY[k]?.label ?? k) + ' down'} onClick={() => move(i, 1)}><Icon name='down' size={14} /></button>
                    <button className='icon-btn !h-7 !w-7' aria-label={'Remove ' + (MODEL_BY_KEY[k]?.label ?? k)} onClick={() => setDraft({ ...draft, chain: draft.chain.filter((x) => x !== k) })}><Icon name='x' size={14} /></button>
                  </div>
                ))}
              </div>
              {draft.chain.length < 10 && (
                <select className='field mt-2 w-full' aria-label='Add a model' value='' onChange={(e) => e.target.value && setDraft({ ...draft, chain: [...draft.chain, e.target.value] })}>
                  <option value=''>Add a model...</option>
                  {MODELS.filter((m) => !draft.chain.includes(m.key)).map((m) => <option key={m.key} value={m.key}>{PROVIDER_LABEL[m.provider]} · {m.label}{m.tools ? '' : ' (no tools)'}{m.vision ? ' · images' : ''}</option>)}
                </select>
              )}
              {noTools.length > 0 && <p className='mt-1.5 text-xs text-[color:var(--muted)]'>{noTools.join(', ')} cannot use tools, so they are skipped whenever this agent needs a tool.</p>}
            </div>
            <Row label='Lead Orchestrator may mention this agent' hint='It is listed in the Lead&apos;s notes. You still pick it yourself in the agent picker.'>
              <Toggle on={draft.leadMayUse} onChange={(v) => setDraft({ ...draft, leadMayUse: v })} label='Lead may mention this agent' />
            </Row>
            {problem && <p role='alert' className='text-sm' style={{ color: 'var(--danger, #f87171)' }}>{problem}</p>}
            <button className='btn-primary w-full' disabled={!draft.name.trim() || !draft.prompt.trim() || draft.chain.length === 0} onClick={commit}>{draft.id ? 'Save changes' : 'Create agent'}</button>
          </div>
        </Sheet>
      )}
    </SubPage>
  );
}
