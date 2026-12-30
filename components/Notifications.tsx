'use client';
// Notification center store and watcher (T24). Notes stay on this device. Device pop-ups only after permission.
import { useEffect, useSyncExternalStore } from 'react';
import { addNote, isQuiet, noteFromTask, type Note, type QuietHours } from '@/lib/notify';

const KEY = 'edith-notes';
const QKEY = 'edith-quiet';
const NONE: Note[] = [];
let cache: Note[] | null = null;
const listeners = new Set<() => void>();

function read<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the list still works until reload */
  }
}
function all(): Note[] {
  if (!cache) {
    const v = read<unknown>(KEY, []);
    cache = Array.isArray(v) ? (v as Note[]) : [];
  }
  return cache;
}
export function setNotes(next: Note[]) {
  cache = next;
  write(KEY, next);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useNotes = () => useSyncExternalStore(subscribe, all, () => NONE);
export const getQuiet = () => read<QuietHours>(QKEY, { on: false, from: 22, to: 7 });
export const setQuiet = (q: QuietHours) => write(QKEY, q);

export function notify(note: Note) {
  const r = addNote(all(), note);
  if (!r.added) return;
  setNotes(r.list);
  if (!document.hidden || typeof Notification === 'undefined' || Notification.permission !== 'granted' || isQuiet(getQuiet(), new Date().getHours())) return;
  void navigator.serviceWorker?.getRegistration().then((reg) => reg?.showNotification(note.title, { body: note.body, tag: note.key, data: { href: note.href }, icon: '/icons/icon-192.png?v=19' }));
}

/** Mounted once in the shell: turns phone task changes into notes. */
export function NotificationWatcher() {
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      const res = await fetch('/api/runner/tasks').catch(() => null);
      // 503 = phone storage is not set up on this server: nothing to watch, stop asking
      if (res?.status === 503) return clearInterval(timer);
      const j = await res?.json().catch(() => null);
      if (stopped || !j?.ok || !Array.isArray(j.tasks)) return;
      for (const t of j.tasks) {
        const n = noteFromTask(t, Date.now());
        if (n) notify(n);
      }
    };
    const timer = setInterval(() => void check(), 30_000);
    void check();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  return null;
}
