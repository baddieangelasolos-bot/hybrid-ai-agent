'use client';

import { type UIMessage } from 'ai';
import { createContext, useContext } from 'react';
import { type AgentKey } from '@/lib/custom';
import { type Attachment } from '@/lib/files';
import { type UserProfile } from '@/lib/profile';
import { type Settings } from '@/lib/settings';
import { type ThreadMeta } from '@/lib/threads';
import type { MemoryFact, Permission } from '@/lib/types';

/* -------------------------------------------------------------------------- */
/*                                 app context                                */
/* -------------------------------------------------------------------------- */

export interface Notice {
  id: string;
  text: string;
}

export interface AppCtx {
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  resetSettings: () => void;
  notify: (text: string) => void;
  openConnectors: (notice?: string) => void;
  permissions: Record<string, Permission>;
  facts: MemoryFact[];
  removeFact: (id: string) => Promise<void>;
  addFactManual: (text: string) => Promise<void>;
  editFact: (id: string, text: string) => Promise<void>;
  profile: UserProfile;
  setProfile: (p: UserProfile) => void;
  resetProfile: () => void;
  /** The shared whiteboard note. The setter also accepts a function so several updates in a row compose. */
  whiteboard: string;
  whiteboardUpdatedAt: number;
  setWhiteboard: (v: string | ((cur: string) => string)) => void;
  logout: () => Promise<void>;
}


export const AppContext = createContext<AppCtx | null>(null);
export function useApp(): AppCtx {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp must be used inside AppProviders');
  return v;
}

/* -------------------------------------------------------------------------- */
/*                                 chat context                               */
/* -------------------------------------------------------------------------- */

export interface RouteInfo {
  agent: string;
  name: string;
  reason: string;
  node: string;
}

export interface ReplyTarget {
  id: string;
  role: 'user' | 'assistant';
  snippet: string;
}

/** Everything that does NOT change while tokens stream. Composer, header and pages use only this. */
export interface ChatMeta {
  status: 'submitted' | 'streaming' | 'ready' | 'error';
  error: Error | undefined;
  busy: boolean;
  route: RouteInfo | null;
  threadId: string;
  incognito: boolean;
  agent: AgentKey;
  threads: ThreadMeta[];
  replyTo: ReplyTarget | null;
  interrupted: boolean;
}

export interface ChatMessagesCtx {
  messages: UIMessage[];
}

export interface ChatActions {
  send: (text: string, attachments?: Attachment[], opts?: { agent?: AgentKey }) => Promise<void>;
  edit: (messageId: string, text: string) => Promise<void>;
  retry: (messageId?: string, another?: boolean) => void;
  branch: (messageId: string) => Promise<void>;
  remove: (messageId: string) => void;
  stop: () => void;
  clearError: () => void;
  decide: (approvalId: string, approved: boolean) => void;
  newChat: (opts?: { incognito?: boolean; id?: string; first?: { text: string; agent?: AgentKey } }) => void;
  openThread: (id: string, then?: { text: string; agent?: AgentKey }) => Promise<void>;
  deleteThread: (id: string) => Promise<void>;
  renameThread: (id: string, title: string) => Promise<void>;
  pinThread: (id: string) => Promise<void>;
  deleteAllThreads: () => Promise<void>;
  exportAll: () => Promise<string>;
  importAll: (raw: string) => Promise<{ chats: number; facts: string[] } | null>;
  setAgent: (a: AgentKey) => void;
  setReplyTo: (r: ReplyTarget | null) => void;
  resume: () => void;
  dismissInterrupt: () => void;
}

export const MetaContext = createContext<ChatMeta | null>(null);
export const MessagesContext = createContext<ChatMessagesCtx | null>(null);
export const ActionsContext = createContext<ChatActions | null>(null);

/** Stable identity across streaming updates, so finished messages never re-render. */
export function useChatActions(): ChatActions {
  const v = useContext(ActionsContext);
  if (!v) throw new Error('useChatActions must be used inside AppProviders');
  return v;
}
/** Changes only when something other than streamed text changes (busy, agent, thread, error...). */
export function useChatMeta(): ChatMeta {
  const v = useContext(MetaContext);
  if (!v) throw new Error('useChatMeta must be used inside AppProviders');
  return v;
}
/** Changes on every streamed token. Use only where the message list itself is needed. */
export function useChatMessages(): UIMessage[] {
  const v = useContext(MessagesContext);
  if (!v) throw new Error('useChatMessages must be used inside AppProviders');
  return v.messages;
}
/** Back-compat alias: the light, non-streaming context. */
export const useChatCtx = useChatMeta;

