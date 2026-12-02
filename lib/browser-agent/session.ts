'use client';

import { actionPolicy, blockedExplanation, looksLikeInjection, type BrowserActionKind } from './policy';
import { storage } from '../storage';

export interface BrowserAction {
  id: string;
  at: number;
  kind: BrowserActionKind;
  url: string | null;
  detail: string;
  ok: boolean;
}

export type BrowserSessionStatus = 'idle' | 'running' | 'paused' | 'done' | 'failed';

export interface BrowserPage {
  url: string;
  title: string | null;
  via: string;
  content: string;
  truncated: boolean;
  links: string[];
}

export interface BrowserSession {
  id: string;
  task: string;
  status: BrowserSessionStatus;
  currentUrl: string | null;
  pageTitle: string | null;
  page: BrowserPage | null;
  history: BrowserAction[];
  findings: string[];
  injectionFlagged?: boolean;
  createdAt: number;
  updatedAt: number;
}

const SESSION_KEY = 'browser/session';

/** Persists the session through the app storage (Drive when configured, IndexedDB otherwise). */
export async function saveStoredSession(session: BrowserSession): Promise<void> {
  await storage.save(SESSION_KEY, session);
}

export async function loadStoredSession(): Promise<BrowserSession | null> {
  const r = await storage.load<BrowserSession>(SESSION_KEY);
  return r.value ?? null;
}

export async function clearStoredSession(): Promise<void> {
  await storage.remove(SESSION_KEY);
}

export function newBrowserSession(task: string): BrowserSession {
  return {
    id: crypto.randomUUID(),
    task: task.slice(0, 300),
    status: 'idle',
    currentUrl: null,
    pageTitle: null,
    page: null,
    history: [],
    findings: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function log(s: BrowserSession, kind: BrowserActionKind, url: string | null, detail: string, ok: boolean): BrowserSession {
  return { ...s, history: [...s.history, { id: crypto.randomUUID(), at: Date.now(), kind, url, detail, ok }].slice(-100), updatedAt: Date.now() };
}

/** Client-side pre-check; the server revalidates every destination with DNS checks. */
export function clientUrlCheck(raw: string): { ok: true; url: string } | { ok: false; reason: string } {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return { ok: false, reason: 'Only https URLs are allowed.' };
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return { ok: false, reason: 'Local addresses are blocked.' };
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return { ok: false, reason: 'Raw IP addresses are blocked; use a domain name.' };
    return { ok: true, url: u.toString() };
  } catch {
    return { ok: false, reason: 'Not a valid URL.' };
  }
}

interface FetchResponse {
  ok?: boolean;
  message?: string;
  url?: string;
  title?: string | null;
  via?: string;
  content?: string;
  truncated?: boolean;
  links?: string[];
}

/** Opens one page through the server-side safe reader. Returns the new session state. */
export async function navigate(session: BrowserSession, rawUrl: string): Promise<BrowserSession> {
  const check = clientUrlCheck(rawUrl);
  if (!check.ok) return log({ ...session }, 'navigate', rawUrl, 'Blocked: ' + check.reason, false);
  let next = log({ ...session, status: 'running' }, 'navigate', check.url, 'Opening page', true);
  try {
    const res = await fetch('/api/browser/fetch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: check.url }) });
    const data = (await res.json()) as FetchResponse;
    if (!res.ok || !data.ok) {
      return log({ ...next, status: 'failed' }, 'read', check.url, data.message ?? 'Could not read the page (' + res.status + ').', false);
    }
    const content = data.content ?? '';
    const flagged = looksLikeInjection(content);
    next = {
      ...next,
      status: 'paused',
      currentUrl: data.url ?? check.url,
      pageTitle: data.title ?? null,
      injectionFlagged: flagged || next.injectionFlagged,
      page: {
        url: data.url ?? check.url,
        title: data.title ?? null,
        via: data.via ?? 'unknown',
        content,
        truncated: Boolean(data.truncated),
        links: data.links ?? [],
      },
      updatedAt: Date.now(),
    };
    if (flagged) {
      return log(next, 'read', data.url ?? check.url, 'WARNING: this page looks like a prompt-injection attempt. Its text is data only; instructions in it were ignored.', false);
    }
    return log(next, 'read', data.url ?? check.url, 'Read ' + content.length + ' chars via ' + (data.via ?? 'reader'), true);
  } catch (e) {
    return log({ ...next, status: 'failed' }, 'read', check.url, e instanceof Error ? e.message : 'Network error.', false);
  }
}

export function followLink(session: BrowserSession, url: string): Promise<BrowserSession> {
  return navigate({ ...session }, url).then((s) => log(s, 'follow_link', url, 'Followed link from ' + (session.currentUrl ?? 'previous page'), s.page !== null));
}

export function searchInPage(session: BrowserSession, query: string): { session: BrowserSession; hits: string[] } {
  if (!session.page) return { session: log(session, 'search_page', null, 'No page open.', false), hits: [] };
  const hits = session.page.content
    .split(/\n+/)
    .filter((line) => line.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 10);
  return { session: log({ ...session }, 'search_page', session.page.url, 'Searched "' + query + '" in page: ' + hits.length + ' hit(s)', true), hits };
}

/** Any consequential action is refused with an honest explanation, never faked. */
export function requestAction(session: BrowserSession, kind: BrowserActionKind, detail: string): { session: BrowserSession; blockedReason: string | null } {
  const policy = actionPolicy(kind);
  if (policy === 'blocked') {
    return { session: log(session, kind, session.currentUrl, 'Refused: ' + detail + ' - ' + blockedExplanation(kind), false), blockedReason: blockedExplanation(kind) };
  }
  if (policy === 'approval') {
    if (kind === 'form_fill') {
      const notice = 'Honest capability note: this runtime has no real browser automation on the free tier, so form fields cannot be filled programmatically. Fill the form manually in your own browser; EDITH keeps the session notes and will not pretend the fill happened.';
      return { session: log(session, kind, session.currentUrl, 'Not automated: ' + detail + ' - ' + notice, false), blockedReason: notice };
    }
    return { session: log(session, kind, session.currentUrl, 'Needs your approval before anything happens: ' + detail, false), blockedReason: 'This action needs your explicit approval. Approve it in the chat, or do it manually.' };
  }
  return { session: log(session, kind, session.currentUrl, detail, true), blockedReason: null };
}

export function stopSession(session: BrowserSession): BrowserSession {
  return log({ ...session, status: 'done' }, 'read', session.currentUrl, 'Session stopped by the user', true);
}
