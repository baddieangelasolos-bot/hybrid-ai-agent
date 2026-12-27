'use client';

import { useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { Icon } from '@/components/Icons';
import Sheet from '@/components/Sheet';
import { Section, SubPage, Toggle } from '@/components/SettingsUI';
import { allAgentViews, defaultCommands, validateCommand, type CommandDraft, type SlashCommand } from '@/lib/custom';

const label = 'mb-1 block text-xs font-medium text-[color:var(--muted)]';

export default function CommandsPage() {
  const { settings, setSetting, notify } = useApp();
  const commands = settings.commands;
  const [draft, setDraft] = useState<(CommandDraft & { isNew: boolean }) | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const save = (next: SlashCommand[]) => setSetting('commands', next);
  const openEdit = (c: SlashCommand) => {
    setConfirmDelete(false);
    setDraft({ id: c.id, name: c.name, description: c.description, kind: c.kind, prompt: c.prompt ?? '', agent: c.agent ?? '', isNew: false });
  };
  const openNew = () => {
    setConfirmDelete(false);
    setDraft({ id: 'u-' + Date.now().toString(36), name: '', description: '', kind: 'prompt', prompt: '', agent: '', isNew: true });
  };

  const error = draft ? (draft.name.trim() === '' && draft.isNew ? null : validateCommand(draft, commands)) : null;
  const canSave = draft !== null && draft.name.trim() !== '' && validateCommand(draft, commands) === null;

  function commit() {
    if (!draft || !canSave) return;
    const name = draft.name.trim().toLowerCase();
    if (draft.isNew) {
      save([...commands, { id: draft.id, name, description: draft.description.trim(), kind: 'prompt', prompt: (draft.prompt ?? '').trim(), agent: (draft.agent || undefined) as SlashCommand['agent'], enabled: true }]);
    } else {
      save(commands.map((c) => (c.id !== draft.id ? c : { ...c, name, description: draft.description.trim(), ...(c.kind === 'prompt' ? { prompt: (draft.prompt ?? '').trim(), agent: (draft.agent || undefined) as SlashCommand['agent'] } : {}) })));
    }
    notify('Saved /' + name);
    setDraft(null);
  }

  function remove() {
    if (!draft) return;
    if (!confirmDelete) return setConfirmDelete(true);
    save(commands.filter((c) => c.id !== draft.id));
    notify('Deleted /' + draft.name);
    setDraft(null);
  }

  return (
    <SubPage title='Slash commands' subtitle='Type / in the chat box to use them'>
      <Section title={'Your commands (' + commands.length + ')'}>
        <div className='card divide-y divide-[color:var(--line)] overflow-hidden'>
          {commands.length === 0 && <div className='p-4 text-sm text-[color:var(--muted)]'>No commands. Add one, or reset to the defaults.</div>}
          {commands.map((c) => (
            <div key={c.id} className='flex items-center gap-2 py-2 pl-3 pr-2' style={c.enabled ? undefined : { opacity: 0.55 }}>
              <button className='min-w-0 flex-1 text-left' aria-label={'Edit /' + c.name} onClick={() => openEdit(c)}>
                <span className='flex items-center gap-2'>
                  <span className='font-mono text-sm' style={{ color: 'var(--accent)' }}>/{c.name}</span>
                  <span className='rounded-full px-1.5 py-0.5 text-[10px] text-[color:var(--muted)]' style={{ background: 'var(--surface-2)' }}>{c.kind === 'builtin' ? 'built-in' : 'prompt'}</span>
                </span>
                <span className='block truncate text-xs text-[color:var(--muted)]'>{c.description || 'No description'}</span>
              </button>
              <Toggle on={c.enabled} onChange={(v) => save(commands.map((x) => (x.id === c.id ? { ...x, enabled: v } : x)))} label={(c.enabled ? 'Turn off /' : 'Turn on /') + c.name} />
            </div>
          ))}
        </div>
        <div className='mt-3 flex flex-wrap gap-2'>
          <button className='btn-primary inline-flex items-center gap-1.5' onClick={openNew}><Icon name='plus' size={15} /> Add command</button>
          <button
            className='btn-ghost'
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              save(defaultCommands());
              setConfirmReset(false);
              notify('Slash commands are back to the defaults.');
            }}
          >
            {confirmReset ? 'Tap again to reset everything' : 'Reset to defaults'}
          </button>
        </div>
      </Section>

      <Section title='How they work'>
        <div className='card space-y-2 p-3.5 text-[13px] leading-snug text-[color:var(--muted)]'>
          <p><b className='text-[color:var(--ink)]'>Prompt commands</b> send your instructions to the model. Write <code className='font-mono'>{'{{input}}'}</code> where the words you type after the command should go. The chat still shows exactly what you typed.</p>
          <p><b className='text-[color:var(--ink)]'>Built-in commands</b> do things inside the app. You can rename, describe, switch off or delete them, but not change what they do.</p>
          <p>Switching off or deleting <span className='font-mono'>/env</span> is safe: a typed <span className='font-mono'>/env NAME=value</span> is then blocked instead of being sent to a model.</p>
          <p>You can also just say things like &quot;open last chat&quot; or &quot;make Qwen 3.8 27B primary for researcher&quot;.</p>
        </div>
      </Section>

      {draft && (
        <Sheet title={draft.isNew ? 'New command' : 'Edit /' + draft.name} onClose={() => setDraft(null)}>
          <div className='space-y-3'>
            <div>
              <label className={label} htmlFor='cmd-name'>Name</label>
              <div className='flex items-center gap-1'>
                <span className='font-mono text-sm text-[color:var(--muted)]'>/</span>
                <input id='cmd-name' className='field flex-1' value={draft.name} maxLength={24} autoCapitalize='none' autoCorrect='off' spellCheck={false} placeholder='summarize' onChange={(e) => setDraft({ ...draft, name: e.target.value.toLowerCase().replace(/\s+/g, '-') })} />
              </div>
            </div>
            <div>
              <label className={label} htmlFor='cmd-desc'>Short description (shown in the / menu)</label>
              <input id='cmd-desc' className='field w-full' value={draft.description} maxLength={120} placeholder='Summarise text in 5 bullets' onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </div>
            {draft.kind === 'prompt' && (
              <>
                <div>
                  <label className={label} htmlFor='cmd-prompt'>Prompt ({(draft.prompt ?? '').length}/4000)</label>
                  <textarea id='cmd-prompt' className='field min-h-[130px] w-full' value={draft.prompt} maxLength={4000} placeholder={'Summarise the following in 5 short bullets:\n\n{{input}}'} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} />
                </div>
                <div>
                  <label className={label} htmlFor='cmd-agent'>Send to agent</label>
                  <select id='cmd-agent' className='field w-full' value={draft.agent ?? ''} onChange={(e) => setDraft({ ...draft, agent: e.target.value })}>
                    <option value=''>Whatever agent is selected</option>
                    {allAgentViews(settings.customAgents).map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
                  </select>
                </div>
              </>
            )}
            {draft.kind === 'builtin' && <p className='text-xs text-[color:var(--muted)]'>This is a built-in action. You can rename it or change its description. If you delete it, that action stops working until you reset to the defaults.</p>}
            {error && <p role='alert' className='text-sm' style={{ color: 'var(--danger, #f87171)' }}>{error}</p>}
            <div className='flex items-center gap-2 pt-1'>
              <button className='btn-primary flex-1' disabled={!canSave} onClick={commit}>Save</button>
              {!draft.isNew && <button className='btn-ghost' onClick={remove}>{confirmDelete ? 'Tap again to delete' : 'Delete command'}</button>}
            </div>
          </div>
        </Sheet>
      )}
    </SubPage>
  );
}
