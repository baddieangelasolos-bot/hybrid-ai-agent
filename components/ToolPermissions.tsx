'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import type { ConnectorDef } from '@/lib/connectors/registry';
import { MCP_ID_RE, mcpEnvNames, mcpIdFrom } from '@/lib/mcpNames';
import type { Permission } from '@/lib/types';
import { useApp } from './AppProviders';
import { Icon } from './Icons';
import { Toggle } from './SettingsUI';

type Perms = Record<string, Permission>;

/** Set or clear one key. An empty value removes the key so the tool follows its connector again. */
const withKey = (p: Perms, key: string, v: string): Perms => {
  const next = { ...p };
  if (v) next[key] = v as Permission;
  else delete next[key];
  return next;
};

/** Per-tool permissions for a built-in connector. A tool can be blocked or made stricter, never looser than its connector. */
export function BuiltinToolPermissions({ connector, permissions, onChange }: { connector: ConnectorDef; permissions: Perms; onChange: (p: Perms) => void }) {
  const seen = new Set<string>();
  const tools = connector.tools.filter((t) => (seen.has(t.name) ? false : (seen.add(t.name), true)));
  if (tools.length === 0) return null;
  return (
    <details className='mt-2 text-xs'>
      <summary className='cursor-pointer select-none text-[color:var(--muted)]'>Per-tool permissions ({tools.length})</summary>
      <ul className='mt-2 space-y-1.5'>
        {tools.map((t) => (
          <li key={t.name} className='flex items-center justify-between gap-2'>
            <span className='min-w-0 truncate'>
              <code>{t.name}</code>
              <span className='ml-1.5 text-[10px] text-[color:var(--muted)]'>{t.risk === 'critical' ? 'always asks' : t.risk === 'write' ? 'writes' : 'reads'}</span>
            </span>
            <select aria-label={'Permission for ' + t.name} className='field !w-auto !py-0.5 text-xs' value={permissions[connector.id + '/' + t.name] ?? ''} onChange={(e) => onChange(withKey(permissions, connector.id + '/' + t.name, e.target.value))}>
              <option value=''>Same as connector</option>
              <option value='ask'>Ask first</option>
              <option value='blocked'>Blocked</option>
            </select>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface Saved {
  id: string;
  host: string;
  hasToken: boolean;
}
interface ToolRow {
  name: string;
  description: string;
  readOnly: boolean;
}
interface TestResult {
  ok: boolean;
  name?: string | null;
  version?: string | null;
  ms?: number;
  tools?: ToolRow[];
  message?: string;
}

/** The user's own MCP servers: add, test, per-tool permissions, disconnect. Addresses and tokens go to Vercel env vars and are never shown back. */
export function McpServers({ permissions, onChange, redeploy }: { permissions: Perms; onChange: (p: Perms) => void; redeploy: boolean }) {
  const { settings, setSetting } = useApp();
  const [servers, setServers] = useState<Saved[] | null>(null);
  const [pending, setPending] = useState<string[]>([]);
  const [tests, setTests] = useState<Record<string, TestResult>>({});
  const [form, setForm] = useState({ name: '', url: '', token: '' });
  const [formTest, setFormTest] = useState<TestResult | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    const r = await apiRequest<{ servers: Saved[] }>('/api/mcp');
    setServers(r.ok && r.data ? r.data.servers : []);
  }, []);
  useEffect(() => void load(), [load]);

  async function test(id: string) {
    setBusy('test:' + id);
    const r = await apiRequest<TestResult>('/api/mcp', { method: 'POST', body: { id } });
    setTests((t) => ({ ...t, [id]: r.data && 'ok' in r.data ? r.data : { ok: false, message: r.message } }));
    setBusy('');
  }

  async function testForm() {
    setBusy('form');
    const r = await apiRequest<TestResult>('/api/mcp', { method: 'POST', body: { url: form.url.trim(), token: form.token.trim() || undefined } });
    setFormTest(r.data && 'ok' in r.data ? r.data : { ok: false, message: r.message });
    setBusy('');
  }

  const id = mcpIdFrom(form.name);
  const problem = !form.name.trim() ? '' : !MCP_ID_RE.test(id) ? 'Use letters or numbers in the name.' : [...(servers ?? []).map((s) => s.id), ...pending].includes(id) ? 'A server with this name already exists.' : form.url && !/^https:\/\//i.test(form.url.trim()) ? 'The address must start with https://' : '';

  async function save() {
    if (!form.name.trim() || problem || !/^https:\/\//i.test(form.url.trim())) return;
    setBusy('save');
    const names = mcpEnvNames(id);
    const vars: Record<string, string> = { [names.url]: form.url.trim() };
    if (form.token.trim()) vars[names.token] = form.token.trim();
    const r = await apiRequest<{ redeploy?: { ok: boolean } }>('/api/settings', { method: 'POST', body: { vars, redeploy } });
    setBusy('');
    if (!r.ok) return setMsg({ ok: false, text: r.message || 'Could not save. Check that VERCEL_TOKEN is set.' });
    setPending((p) => [...p, id]);
    onChange({ ...permissions, ['mcp:' + id]: 'ask' });
    setMsg({ ok: true, text: form.name.trim() + ' saved to Vercel. ' + (r.data?.redeploy?.ok ? 'A redeploy started: its tools appear when it finishes.' : 'Redeploy the app to switch it on.') });
    setForm({ name: '', url: '', token: '' });
    setFormTest(null);
    setAdding(false);
  }

  async function remove(sid: string) {
    if (confirm !== sid) return setConfirm(sid);
    setBusy('remove:' + sid);
    const names = mcpEnvNames(sid);
    await apiRequest('/api/env', { method: 'DELETE', body: { key: names.token, redeploy: false } });
    const r = await apiRequest('/api/env', { method: 'DELETE', body: { key: names.url, redeploy } });
    setBusy('');
    setConfirm('');
    const next = { ...permissions };
    for (const k of Object.keys(next)) if (k === 'mcp:' + sid || k.startsWith('mcp:' + sid + '/')) delete next[k];
    onChange(next);
    setPending((p) => p.filter((x) => x !== sid));
    setMsg(r.ok ? { ok: true, text: sid + ' disconnected. Its address and token were deleted from Vercel.' } : { ok: false, text: 'The permissions were cleared, but Vercel did not confirm the delete: ' + r.message });
    void load();
  }

  const all: Saved[] = [...(servers ?? []), ...pending.filter((p) => !(servers ?? []).some((s) => s.id === p)).map((p) => ({ id: p, host: 'waiting for redeploy', hasToken: false }))];

  return (
    <section aria-label='MCP servers' className='glass rounded-2xl p-4'>
      <div className='flex items-start justify-between gap-2'>
        <div>
          <h3 className='text-sm font-semibold'>Your MCP servers</h3>
          <p className='mt-1 text-xs leading-relaxed text-[color:var(--muted)]'>Connect any MCP server that speaks Streamable HTTP (address ending in /mcp). Agents with MCP tools (Coder, Researcher, and your own agents) can then use its tools. Addresses and tokens are stored in Vercel and never shown again.</p>
        </div>
      </div>

      {msg && <p role='status' className='mt-2 rounded-lg px-3 py-2 text-xs' style={{ background: msg.ok ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.1)', color: msg.ok ? '#6ee7b7' : '#fca5a5' }}>{msg.text}</p>}

      <ul className='mt-3 space-y-3'>
        {all.map((s) => {
          const t = tests[s.id];
          const serverPerm = permissions['mcp:' + s.id] ?? 'ask';
          return (
            <li key={s.id} className='rounded-xl p-3' style={{ background: 'var(--surface-2)' }}>
              <div className='flex items-center justify-between gap-2'>
                <div className='min-w-0'>
                  <div className='truncate text-sm font-medium'>{s.id}</div>
                  <div className='truncate text-[11px] text-[color:var(--muted)]'>{s.host}{s.hasToken ? ' · token set' : ''}</div>
                </div>
                <div className='flex items-center gap-1.5'>
                  <Toggle on={!settings.connectors.off.includes('mcp:' + s.id)} onChange={(v) => setSetting('connectors', { ...settings.connectors, off: v ? settings.connectors.off.filter((x) => x !== 'mcp:' + s.id) : [...new Set([...settings.connectors.off, 'mcp:' + s.id])] })} label={'Switch ' + (settings.connectors.off.includes('mcp:' + s.id) ? 'on ' : 'off ') + s.id} />
                  <select aria-label={'Permission for server ' + s.id} className='field !w-auto !py-1 text-xs' value={serverPerm} onChange={(e) => onChange({ ...permissions, ['mcp:' + s.id]: e.target.value as Permission })}>
                    <option value='ask'>Ask first</option>
                    <option value='always'>Allow read-only tools</option>
                    <option value='blocked'>Blocked</option>
                  </select>
                  <button className='ghost-btn rounded-lg px-2.5 py-1 text-xs' disabled={busy === 'test:' + s.id} onClick={() => void test(s.id)} aria-label={'Test ' + s.id}>{busy === 'test:' + s.id ? 'Testing...' : 'Test'}</button>
                  <button className='ghost-btn rounded-lg p-1.5' aria-label={confirm === s.id ? 'Confirm disconnect ' + s.id : 'Disconnect ' + s.id} style={confirm === s.id ? { color: '#f87171' } : undefined} onClick={() => void remove(s.id)}>
                    {confirm === s.id ? <span className='px-1 text-xs'>Tap again</span> : <Icon name='trash' size={13} />}
                  </button>
                </div>
              </div>
              {t && !t.ok && <p role='alert' className='mt-2 text-xs' style={{ color: '#fca5a5' }}>{t.message}</p>}
              {t?.ok && (
                <div className='mt-2'>
                  <p className='text-xs' style={{ color: '#6ee7b7' }}>Connected{t.name ? ' to ' + t.name : ''}{t.version ? ' ' + t.version : ''} in {t.ms} ms · {t.tools?.length ?? 0} tools</p>
                  <ul className='mt-2 space-y-1.5'>
                    {(t.tools ?? []).map((tool) => (
                      <li key={tool.name} className='flex items-center justify-between gap-2 text-xs'>
                        <span className='min-w-0 truncate' title={tool.description}>
                          <code>{tool.name}</code>
                          <span className='ml-1.5 text-[10px] text-[color:var(--muted)]'>{tool.readOnly ? 'reads' : 'writes: always asks'}</span>
                        </span>
                        <select aria-label={'Permission for ' + s.id + ' ' + tool.name} className='field !w-auto !py-0.5 text-xs' value={permissions['mcp:' + s.id + '/' + tool.name] ?? ''} onChange={(e) => onChange(withKey(permissions, 'mcp:' + s.id + '/' + tool.name, e.target.value))}>
                          <option value=''>Same as server</option>
                          <option value='ask'>Ask first</option>
                          <option value='always' disabled={!tool.readOnly}>Allow{tool.readOnly ? '' : ' (writes always ask)'}</option>
                          <option value='blocked'>Blocked</option>
                        </select>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
        {servers !== null && all.length === 0 && <li className='text-xs text-[color:var(--muted)]'>No MCP servers yet.</li>}
      </ul>

      {adding ? (
        <div className='mt-3 space-y-2 rounded-xl p-3' style={{ background: 'var(--surface-2)' }}>
          <label className='block text-xs text-[color:var(--muted)]' htmlFor='mcp-name'>Name</label>
          <input id='mcp-name' className='field w-full' placeholder='Notion' value={form.name} maxLength={30} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <label className='block text-xs text-[color:var(--muted)]' htmlFor='mcp-url'>Server address</label>
          <input id='mcp-url' className='field w-full' placeholder='https://example.com/mcp' autoCapitalize='none' autoCorrect='off' spellCheck={false} value={form.url} onChange={(e) => { setForm({ ...form, url: e.target.value }); setFormTest(null); }} />
          <label className='block text-xs text-[color:var(--muted)]' htmlFor='mcp-token'>Access token (optional)</label>
          <input id='mcp-token' className='field w-full' type='password' autoComplete='off' placeholder='Sent as "Authorization: Bearer ..."' value={form.token} onChange={(e) => { setForm({ ...form, token: e.target.value }); setFormTest(null); }} />
          {problem && <p role='alert' className='text-xs' style={{ color: '#fca5a5' }}>{problem}</p>}
          {formTest && !formTest.ok && <p role='alert' className='text-xs' style={{ color: '#fca5a5' }}>{formTest.message}</p>}
          {formTest?.ok && <p role='status' className='text-xs' style={{ color: '#6ee7b7' }}>It works: {formTest.tools?.length ?? 0} tools found{formTest.name ? ' on ' + formTest.name : ''} ({(formTest.tools ?? []).slice(0, 6).map((x) => x.name).join(', ')}{(formTest.tools?.length ?? 0) > 6 ? '...' : ''}).</p>}
          <div className='flex flex-wrap gap-2 pt-1'>
            <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' disabled={!/^https:\/\//i.test(form.url.trim()) || busy === 'form'} onClick={() => void testForm()}>{busy === 'form' ? 'Testing...' : 'Test connection'}</button>
            <button className='neon-btn rounded-lg px-3 py-1.5 text-xs' disabled={!form.name.trim() || Boolean(problem) || !/^https:\/\//i.test(form.url.trim()) || busy === 'save'} onClick={() => void save()}>{busy === 'save' ? 'Saving...' : 'Save to Vercel'}</button>
            <button className='ghost-btn rounded-lg px-3 py-1.5 text-xs' onClick={() => { setAdding(false); setFormTest(null); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <button className='neon-btn mt-3 flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs' onClick={() => { setMsg(null); setAdding(true); }}>
          <Icon name='plus' size={13} /> Add MCP server
        </button>
      )}
    </section>
  );
}
