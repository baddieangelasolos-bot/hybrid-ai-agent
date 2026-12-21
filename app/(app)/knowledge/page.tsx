'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProviders';
import { PageScroll } from '@/components/AppShell';
import { Icon } from '@/components/Icons';
import { Toggle } from '@/components/SettingsUI';
import { apiRequest } from '@/lib/api';
import { addDocument, deleteDocument, listDocs, MAX_DOCS, MAX_DOC_CHARS, type DocMeta } from '@/lib/rag/store';

const TEXT_TYPES = /\.(txt|md|markdown|csv|json|log|html?)$/i;

export default function KnowledgePage() {
  const { settings, setSetting, notify } = useApp();
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => void listDocs().then(setDocs), []);
  useEffect(refresh, [refresh]);

  const add = async (t: string, body: string, source: string) => {
    setBusy('Adding... (making the search index)');
    const r = await addDocument(t, body, source);
    setBusy('');
    if (!r.ok) return notify(r.error ?? 'Could not add the document.');
    notify(r.keywordOnly ? 'Added. Search works by keywords only (no embedding key worked).' : 'Added with smart search.');
    setTitle(''); setText(''); setUrl('');
    refresh();
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!TEXT_TYPES.test(f.name)) return notify('Use a text file: .txt, .md, .csv, .json or .html. For a PDF, paste its text.');
    if (f.size > MAX_DOC_CHARS * 2) return notify('That file is too big.');
    await add(f.name.replace(/\.[^.]+$/, ''), await f.text(), f.name);
  };

  const addUrl = async () => {
    setBusy('Reading the page...');
    const r = await apiRequest<{ ok?: boolean; content?: string; title?: string; error?: string }>('/api/knowledge/read', { method: 'POST', body: { url } });
    if (!r.ok || !r.data?.ok || !r.data.content) { setBusy(''); return notify(r.ok ? (r.data?.error ?? 'Could not read that page.') : r.message); }
    await add(r.data.title || url, r.data.content, url);
  };

  const live = settings.knowledgeEnabled;
  return (
    <PageScroll title='Knowledge' subtitle='Your documents, searched for every answer'>
      <div className='card stagger mb-4 flex items-center gap-3 p-3.5'>
        <div className='min-w-0 flex-1'>
          <div className='text-[14.5px] font-medium'>{live ? 'EDITH searches your documents' : 'Knowledge is switched off'}</div>
          <div className='text-xs text-[color:var(--muted)]'>Only the few matching passages are sent with a question. Incognito chats skip them. Documents stay on this device (and your Drive backup).</div>
        </div>
        <Toggle on={live} onChange={(v) => setSetting('knowledgeEnabled', v)} label='Use Knowledge in chats' />
      </div>

      <section className='card mb-4 space-y-2.5 p-3.5' aria-label='Add a document'>
        <h2 className='text-sm font-medium'>Add a document</h2>
        <input className='field' value={title} onChange={(e) => setTitle(e.target.value)} placeholder='Title (optional)' aria-label='Document title' maxLength={120} />
        <textarea className='field min-h-[110px]' value={text} onChange={(e) => setText(e.target.value)} placeholder='Paste text here...' aria-label='Document text' />
        <div className='flex flex-wrap gap-2'>
          <button type='button' className='neon-btn rounded-xl px-4 py-2 text-sm' disabled={!!busy || text.trim().length < 20 || (docs?.length ?? 0) >= MAX_DOCS} onClick={() => void add(title, text, 'pasted')}>Add text</button>
          <button type='button' className='ghost-btn rounded-xl px-4 py-2 text-sm' disabled={!!busy} onClick={() => file.current?.click()}><Icon name='upload' size={15} /> Add a file</button>
          <input ref={file} type='file' hidden accept='.txt,.md,.markdown,.csv,.json,.log,.html,.htm,text/*' onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        <div className='flex gap-2'>
          <input className='field' value={url} onChange={(e) => setUrl(e.target.value)} placeholder='...or a web page address' aria-label='Web page address' inputMode='url' />
          <button type='button' className='ghost-btn whitespace-nowrap rounded-xl px-4 text-sm' disabled={!!busy || !/^https?:\/\//i.test(url.trim())} onClick={() => void addUrl()}>Add page</button>
        </div>
        {busy && <p className='text-xs text-[color:var(--muted)]' role='status'>{busy}</p>}
      </section>

      <h2 className='mb-2 px-1 text-xs font-medium uppercase tracking-wide text-[color:var(--muted)]'>Your documents ({docs?.length ?? 0}/{MAX_DOCS})</h2>
      <div className='card divide-y divide-[color:var(--line)]'>
        {docs === null ? <p className='p-3.5 text-sm text-[color:var(--muted)]'>Loading...</p> : docs.length === 0 ? <p className='p-3.5 text-sm text-[color:var(--muted)]'>Nothing yet. Add notes, a manual, a policy or any text, then ask EDITH about it.</p> : docs.map((d) => (
          <div key={d.id} className='flex items-center gap-3 p-3.5'>
            <div className='min-w-0 flex-1'>
              <div className='truncate text-sm font-medium'>{d.title}</div>
              <div className='truncate text-[11px] text-[color:var(--muted)]'>{d.chunks} passages · {Math.round(d.chars / 1000)}k characters · {d.embedder ? 'smart search (' + d.embedder + ')' : 'keyword search'} · {new Date(d.addedAt).toLocaleDateString()}</div>
            </div>
            <button type='button' className='ghost-btn rounded-lg p-2' aria-label={'Remove ' + d.title} onClick={() => void deleteDocument(d.id).then(refresh)}><Icon name='trash' size={16} /></button>
          </div>
        ))}
      </div>
    </PageScroll>
  );
}
