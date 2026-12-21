'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '@/lib/api';
import { addFact, deleteFact, loadFacts, saveFactVerified, updateFact } from '@/lib/memory';
import { BOARD_MAX } from '@/lib/board';
import { DEFAULT_PROFILE, PROFILE_KEY, PROFILE_LOCAL_KEY, type UserProfile } from '@/lib/profile';
import { DEFAULT_SETTINGS, SETTINGS_STORE_KEY, applyTheme, loadSettingsLocal, sanitizeSettings, saveSettingsLocal, type Settings } from '@/lib/settings';
import { storage } from '@/lib/storage';
import type { MemoryFact, Permission } from '@/lib/types';
import ConnectorsDrawer from './ConnectorsDrawer';
import { AppContext, type AppCtx, type Notice } from './appContext';
import ChatEngine from './ChatEngine';
import { LoginScreen, Splash } from './LoginScreen';

// The hooks and types live in appContext.tsx; they are still exported from here so existing imports keep working.
export { useApp, useChatActions, useChatMessages, useChatMeta, useChatCtx } from './appContext';
export type { AppCtx, ChatActions, ChatMessagesCtx, ChatMeta, ReplyTarget, RouteInfo } from './appContext';

const BOARD_KEY = 'board/whiteboard';
const BOARD_LOCAL_KEY = 'hya:whiteboard';

/* -------------------------------------------------------------------------- */
/*                                  provider                                  */
/* -------------------------------------------------------------------------- */

export default function AppProviders({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [permissions, setPermissions] = useState<Record<string, Permission>>({});
  const [facts, setFacts] = useState<MemoryFact[]>([]);
  const [profile, setProfileState] = useState<UserProfile>(DEFAULT_PROFILE);
  const profileTimer = useRef<number | undefined>(undefined);
  const [board, setBoardState] = useState<{ text: string; updatedAt: number }>({ text: '', updatedAt: 0 });
  const boardRef = useRef(board);
  const boardTimer = useRef<number | undefined>(undefined);
  const [drawer, setDrawer] = useState<{ open: boolean; notice: { type: 'ok' | 'error'; text: string } | null }>({ open: false, notice: null });
  const syncTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const s = loadSettingsLocal();
    setSettings(s);
    applyTheme(s);
    try {
      const raw = localStorage.getItem(PROFILE_LOCAL_KEY);
      if (raw) setProfileState({ ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<UserProfile>) });
    } catch {
      /* ignore broken saved profile */
    }
    try {
      const raw = localStorage.getItem(BOARD_LOCAL_KEY);
      if (raw) {
        const b = JSON.parse(raw) as { text?: string; updatedAt?: number };
        const next = { text: String(b.text ?? '').slice(0, BOARD_MAX), updatedAt: Number(b.updatedAt ?? 0) };
        boardRef.current = next;
        setBoardState(next);
      }
    } catch {
      /* ignore a broken saved whiteboard */
    }
    void apiRequest<{ authed?: boolean }>('/api/auth').then((r) => setAuthed(Boolean(r.data?.authed)));
  }, []);

  useEffect(() => {
    if (settings.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme(settings);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [settings]);

  useEffect(() => {
    if (!authed) return;
    storage.startHealthMonitor();
    void storage.load<Settings>(SETTINGS_STORE_KEY).then((r) => {
      if (r.value && r.source === 'drive' && !localStorage.getItem('hya:settings')) {
        const merged = sanitizeSettings({ ...DEFAULT_SETTINGS, ...r.value });
        setSettings(merged);
        saveSettingsLocal(merged);
        applyTheme(merged);
      }
    });
    void storage.load<UserProfile>(PROFILE_KEY).then((r) => {
      if (r.value && !localStorage.getItem(PROFILE_LOCAL_KEY)) {
        const merged = { ...DEFAULT_PROFILE, ...r.value };
        setProfileState(merged);
        try {
          localStorage.setItem(PROFILE_LOCAL_KEY, JSON.stringify(merged));
        } catch {
          /* ignore */
        }
      }
    });
    void storage.load<{ text: string; updatedAt: number }>(BOARD_KEY).then((r) => {
      if (r.value && typeof r.value.text === 'string' && !localStorage.getItem(BOARD_LOCAL_KEY)) {
        const next = { text: r.value.text.slice(0, BOARD_MAX), updatedAt: Number(r.value.updatedAt ?? 0) };
        boardRef.current = next;
        setBoardState(next);
        try {
          localStorage.setItem(BOARD_LOCAL_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
      }
    });
    void storage.load<Record<string, Permission>>('prefs/permissions').then((r) => r.value && setPermissions(r.value));
    void loadFacts().then(setFacts);
    const params = new URLSearchParams(window.location.search);
    const conn = params.get('connector');
    if (conn) {
      const status = params.get('status');
      const msg = (params.get('msg') ?? '').slice(0, 240);
      let notice: { type: 'ok' | 'error'; text: string };
      if (conn === 'google_connected' || (conn === 'google_drive' && status === 'ok')) {
        notice = { type: 'ok', text: msg || 'Google Drive connected.' };
      } else if (conn === 'google_drive') {
        notice = { type: 'error', text: 'Google Drive was NOT connected. ' + (msg || 'Google gave no reason. Try Authorize again.') };
      } else {
        notice = { type: status === 'error' ? 'error' : 'ok', text: msg || 'Connector update: ' + conn };
      }
      setDrawer({ open: true, notice });
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [authed]);

  const notify = useCallback((text: string) => {
    const id = crypto.randomUUID();
    setNotices((n) => [...n, { id, text }].slice(-3));
    window.setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 6000);
  }, []);

  const setSetting = useCallback<AppCtx['setSetting']>((key, value) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      saveSettingsLocal(next);
      applyTheme(next);
      window.clearTimeout(syncTimer.current);
      syncTimer.current = window.setTimeout(() => void storage.save(SETTINGS_STORE_KEY, next), 1200);
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    saveSettingsLocal(DEFAULT_SETTINGS);
    applyTheme(DEFAULT_SETTINGS);
    setSettings(DEFAULT_SETTINGS);
    void storage.save(SETTINGS_STORE_KEY, DEFAULT_SETTINGS);
  }, []);

  const removeFact = useCallback(async (id: string) => setFacts(await deleteFact(id)), []);
  const addFactManual = useCallback(async (text: string) => setFacts(await addFact({ fact: text, tag: 'manual' })), []);
  const editFact = useCallback(async (id: string, text: string) => setFacts(await updateFact(id, text)), []);
  const setProfile = useCallback((p: UserProfile) => {
    const next = { ...p, updatedAt: Date.now() };
    setProfileState(next);
    try {
      localStorage.setItem(PROFILE_LOCAL_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    window.clearTimeout(profileTimer.current);
    profileTimer.current = window.setTimeout(() => void storage.save(PROFILE_KEY, next), 1200);
  }, []);
  const resetProfile = useCallback(() => setProfile({ ...DEFAULT_PROFILE }), [setProfile]);
  const setWhiteboard = useCallback((v: string | ((cur: string) => string)) => {
    const text = (typeof v === 'function' ? v(boardRef.current.text) : v).slice(0, BOARD_MAX);
    const next = { text, updatedAt: Date.now() };
    boardRef.current = next;
    setBoardState(next);
    try {
      localStorage.setItem(BOARD_LOCAL_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    window.clearTimeout(boardTimer.current);
    boardTimer.current = window.setTimeout(() => void storage.save(BOARD_KEY, next), 1200);
  }, []);
  const saveMemory = useCallback(async (f: { fact: string; tag?: string }) => {
    const r = await saveFactVerified(f);
    if (r.facts) setFacts(r.facts);
    return r.result;
  }, []);
  const logout = useCallback(async () => {
    await apiRequest('/api/auth', { method: 'DELETE' });
    window.location.href = '/';
  }, []);
  const openConnectors = useCallback((notice?: string) => setDrawer({ open: true, notice: notice ? { type: 'ok', text: notice } : null }), []);

  const onPermissions = useCallback((next: Record<string, Permission>) => {
    setPermissions(next);
    void storage.save('prefs/permissions', next);
  }, []);

  const app = useMemo<AppCtx>(
    () => ({ settings, setSetting, resetSettings, notify, openConnectors, permissions, facts, removeFact, addFactManual, editFact, profile, setProfile, resetProfile, whiteboard: board.text, whiteboardUpdatedAt: board.updatedAt, setWhiteboard, logout }),
    [settings, setSetting, resetSettings, notify, openConnectors, permissions, facts, removeFact, addFactManual, editFact, profile, setProfile, resetProfile, board, setWhiteboard, logout],
  );

  if (authed === null) return <Splash />;
  if (!authed) return <LoginScreen onLoggedIn={() => setAuthed(true)} />;

  return (
    <AppContext.Provider value={app}>
      <ChatEngine facts={facts} saveMemory={saveMemory}>
        {children}
      </ChatEngine>
      <ConnectorsDrawer open={drawer.open} onClose={() => setDrawer({ open: false, notice: null })} permissions={permissions} onPermissionsChange={onPermissions} initialNotice={drawer.notice ?? undefined} />
      <div className='pointer-events-none fixed inset-x-0 z-[70] flex flex-col items-center gap-2 px-4' style={{ top: 'calc(env(safe-area-inset-top) + 68px)' }}>
        {notices.map((n) => (
          <div key={n.id} className='glass-strong pop-in pointer-events-auto max-w-md rounded-2xl px-4 py-2.5 text-sm' style={{ boxShadow: 'var(--shadow)' }}>
            {n.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

