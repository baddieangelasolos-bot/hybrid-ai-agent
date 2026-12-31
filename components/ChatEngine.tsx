'use client';

import { notify } from './Notifications';
import { saveChatSummary } from '@/lib/summary-client';
import { parseBackup, planRestore, BACKUP_VERSION } from '@/lib/restore';
import { Chat, useChat } from '@ai-sdk/react';
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type UIMessage } from 'ai';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AGENTS, effectiveChain } from '@/lib/agents';
import { isBuiltinAgent, type AgentKey } from '@/lib/custom';
import { apiRequest } from '@/lib/api';
import { applyCommands, expandLastUserMessage, parseCommand, type ChatCommand } from '@/lib/commands';
import { fileTextPart, isMarkerText, replyTextPart, type Attachment } from '@/lib/files';
import { MODEL_BY_KEY } from '@/lib/models';
import { extractMentions } from '@/lib/connectors/modes';
import { retrieve } from '@/lib/rag/store';
import { selectFactsForPrompt, type VerifiedSave } from '@/lib/memory';
import { applyBoardOp, BOARD_MAX, type BoardOp } from '@/lib/board';
import { learnFromMessage } from '@/lib/profile';
import { haptic, loadCooldowns, mergeServerLedger } from '@/lib/settings';
import { storage } from '@/lib/storage';
import { THREAD_INDEX_KEY, compactForSave, listThreads, loadThread, newId, previewFrom, threadKey, titleFrom, type ThreadMeta } from '@/lib/threads';
import type { MemoryFact } from '@/lib/types';
import { speak } from '@/lib/voice';
import { ActionsContext, MessagesContext, MetaContext, useApp, type ChatActions, type ChatMessagesCtx, type ChatMeta, type ReplyTarget, type RouteInfo } from './appContext';

/* -------------------------------------------------------------------------- */
/*                                   helpers                                  */
/* -------------------------------------------------------------------------- */

/** True when the newest step of the last assistant message is only finished tool calls and one of them is the browser-run saveMemoryFact: then the chat continues by itself. */
/** Text of the newest user message, for @ mentions. */
function lastUserText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue;
    return (messages[i].parts as Array<{ type: string; text?: string }>).filter((p) => p.type === 'text').map((p) => p.text ?? '').join(' ');
  }
  return '';
}

function memoryToolStepDone(messages: UIMessage[]): boolean {
  const m = messages[messages.length - 1];
  if (!m || m.role !== 'assistant') return false;
  const parts = m.parts as unknown as Array<{ type: string; state?: string }>;
  let start = -1;
  parts.forEach((p, i) => { if (p.type === 'step-start') start = i; });
  const step = parts.slice(start + 1);
  const calls = step.filter((p) => p.type.startsWith('tool-'));
  if (calls.length === 0 || step.some((p) => p.type === 'text' && (p as { text?: string }).text)) return false;
  const done = (p: { state?: string }) => p.state === 'output-available' || p.state === 'output-error';
  return calls.every(done) && calls.some((p) => p.type === 'tool-saveMemoryFact');
}

interface PartLike {
  type: string;
  text?: string;
  url?: string;
  output?: Record<string, unknown>;
  [k: string]: unknown;
}

/** Keeps requests small: old attachments and generated images are not re-uploaded every turn. */
function slimForSend(messages: UIMessage[]): UIMessage[] {
  let lastUser = -1;
  messages.forEach((m, i) => m.role === 'user' && (lastUser = i));
  return messages.map((m, i) => ({
    ...m,
    parts: (m.parts as unknown as PartLike[]).map((p) => {
      if (p.type === 'file' && i < lastUser) return { type: 'text', text: '[attachment omitted]' };
      if (p.type.startsWith('tool-') && p.output && typeof p.output.dataUrl === 'string' && p.output.dataUrl.length > 1000) {
        return { ...p, output: { ...p.output, dataUrl: '', omitted: true } };
      }
      return p;
    }) as unknown as UIMessage['parts'],
  }));
}

const MAX_BODY = 4_300_000;

/* -------------------------------------------------------------------------- */
/*                                chat engine                                 */
/* -------------------------------------------------------------------------- */

const ACTION_KEYS = ['send', 'edit', 'retry', 'branch', 'remove', 'stop', 'clearError', 'decide', 'newChat', 'openThread', 'deleteThread', 'renameThread', 'pinThread', 'deleteAllThreads', 'exportAll', 'importAll', 'setAgent', 'setReplyTo', 'resume', 'dismissInterrupt'] as const;
const NETWORK_ERR = /network|failed to fetch|load failed|terminated|connection|abort|econnreset|socket|timed? ?out/i;

export default function ChatEngine({ children, facts, saveMemory }: { children: ReactNode; facts: MemoryFact[]; saveMemory: (f: { fact: string; tag?: string }) => Promise<VerifiedSave> }) {
  const app = useApp();
  const router = useRouter();
  const { settings, profile } = app;
  const [agent, setAgent] = useState<AgentKey>(settings.agent);
  const [incognito, setIncognito] = useState(false);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [threads, setThreads] = useState<ThreadMeta[]>([]);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [interrupted, setInterrupted] = useState(false);

  const ref = useRef({ settings, permissions: app.permissions, facts, agent, incognito, profile, replyTo, whiteboard: app.whiteboard, rotation: 0 });
  ref.current = { ...ref.current, settings, permissions: app.permissions, facts, agent, incognito, profile, replyTo, whiteboard: app.whiteboard };
  const threadsRef = useRef<ThreadMeta[]>([]);
  threadsRef.current = threads;
  const branchOf = useRef<Record<string, string>>({});
  const handled = useRef(new Set<string>());

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat',
        prepareSendMessagesRequest: async ({ messages, id, trigger, messageId }) => {
          const s = ref.current;
          // Slash commands the user wrote are expanded here, for the request only; the chat keeps showing what was typed.
          const exp = expandLastUserMessage(slimForSend(messages), s.settings.commands);
          const customs = s.settings.customAgents;
          // Your documents: only the few passages that match this message travel with it (keywords alone if no embedding key works).
          const knowledge = s.settings.knowledgeEnabled && !s.incognito ? await retrieve(lastUserText(exp.messages)).catch(() => []) : [];
          const wanted: AgentKey = exp.agent && (exp.agent in AGENTS || customs.some((c) => c.id === exp.agent)) ? exp.agent : s.agent;
          const body = {
            id,
            trigger,
            messageId,
            messages: exp.messages,
            permissions: s.permissions,
            persona: s.settings.persona,
            memory: s.settings.memoryEnabled && !s.incognito ? selectFactsForPrompt(s.facts, lastUserText(exp.messages)) : [],
            profile: s.settings.memoryEnabled && !s.incognito ? s.profile : undefined,
            chains: s.settings.chains,
            disabledProviders: s.settings.disabledProviders,
            connectorControls: s.settings.connectors,
            localBrain: s.settings.localBrain,
            knowledge,
            mentions: extractMentions(lastUserText(exp.messages)),
            efforts: s.settings.efforts,
            agent: wanted,
            customAgent: customs.find((c) => c.id === wanted),
            leadAgents: customs.filter((c) => c.leadMayUse).slice(0, 5).map((c) => ({ name: c.name, tagline: c.tagline })),
            noSkills: true,
            whiteboard: s.incognito ? '' : s.whiteboard.slice(0, BOARD_MAX),
            tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
            incognito: s.incognito,
            rotation: s.rotation,
            cooldowns: loadCooldowns(),
          };
          if (JSON.stringify(body).length > MAX_BODY) throw new Error('This message with its attachments is too large to send (limit about 4 MB). Remove or shrink a file.');
          return { body };
        },
        fetch: async (url, init) => {
          const res = await fetch(url, init);
          const id = res.headers.get('x-agent-id');
          if (id) setRoute({ agent: id, name: res.headers.get('x-agent-name') ?? id, reason: res.headers.get('x-agent-reason') ?? '', node: res.headers.get('x-agent-node') ?? '' });
          if (res.status === 401) window.location.reload();
          return res;
        },
      }),
    [],
  );

  const saveMemoryRef = useRef(saveMemory);
  saveMemoryRef.current = saveMemory;
  const makeChat = useCallback((id: string, initial: UIMessage[]) => {
    const c: Chat<UIMessage> = new Chat<UIMessage>({
      id,
      messages: initial,
      transport,
      sendAutomaticallyWhen: (o) => lastAssistantMessageIsCompleteWithApprovalResponses(o) || memoryToolStepDone(o.messages),
      // saveMemoryFact runs HERE (the server cannot write to your storage): save, read back, then tell the model the real result.
      onToolCall: ({ toolCall }) => {
        if (toolCall.dynamic || toolCall.toolName !== 'saveMemoryFact') return;
        const input = (toolCall.input ?? {}) as { fact?: unknown; tag?: unknown };
        void saveMemoryRef.current({ fact: typeof input.fact === 'string' ? input.fact : '', tag: typeof input.tag === 'string' ? input.tag : undefined }).then((output) => {
          void c.addToolOutput({ tool: 'saveMemoryFact', toolCallId: toolCall.toolCallId, output });
        });
      },
      // A reply that ends while EDITH is in the background is listed in Notifications (never for incognito chats).
      onFinish: ({ message, isAbort, isError }) => {
        if (!document.hidden || isAbort || id.startsWith('incognito-')) return;
        notify({ key: 'reply:' + message.id, type: isError ? 'failed' : 'reply', title: isError ? 'A reply failed' : 'EDITH replied', body: 'Open the chat to read it.', href: '/', at: Date.now(), read: false });
      },
    });
    return c;
  }, [transport]);
  const [chat, setChat] = useState<Chat<UIMessage>>(() => makeChat(newId(), []));
  const { messages, status, error, sendMessage, regenerate, setMessages, stop, clearError, addToolApprovalResponse } = useChat({ chat, experimental_throttle: 90 });
  const busy = status === 'submitted' || status === 'streaming';

  /* ---------- threads index ---------- */
  useEffect(() => {
    void listThreads().then(setThreads);
  }, []);

  const persistNow = useCallback(async () => {
    const id = chat.id;
    const msgs = chat.messages;
    if (ref.current.incognito || msgs.length === 0) return;
    await storage.save(threadKey(id), compactForSave(msgs));
    const prev = threadsRef.current.find((t) => t.id === id);
    const meta: ThreadMeta = {
      id,
      title: prev?.title ?? titleFrom(msgs),
      updatedAt: Date.now(),
      preview: previewFrom(msgs),
      agent: ref.current.agent,
      branchOf: prev?.branchOf ?? branchOf.current[id],
      pinned: prev?.pinned,
    };
    const next = [meta, ...threadsRef.current.filter((t) => t.id !== id)];
    setThreads(next);
    await storage.save(THREAD_INDEX_KEY, next);
  }, [chat]);

  useEffect(() => {
    if (incognito || messages.length === 0 || busy) return;
    const t = window.setTimeout(() => void persistNow(), 500);
    return () => window.clearTimeout(t);
  }, [messages, busy, incognito, persistNow]);

  useEffect(() => {
    const flush = () => document.visibilityState === 'hidden' && void persistNow();
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [persistNow]);

  /* ---------- recovery when Chrome was in the background ---------- */
  const busyRef = useRef(false);
  busyRef.current = busy;
  const lastProgress = useRef(Date.now());
  const hiddenAt = useRef(0);
  const returnedAt = useRef(0);
  const autoRetried = useRef(false);

  useEffect(() => {
    lastProgress.current = Date.now();
  }, [messages, status]);

  useEffect(() => {
    const back = (kind: 'visibility' | 'focus' | 'online') => {
      if (kind === 'visibility' && document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
        return;
      }
      const wasAway = hiddenAt.current > 0 && Date.now() - hiddenAt.current > 1500;
      if (kind !== 'online' && !wasAway) return;
      hiddenAt.current = 0;
      returnedAt.current = Date.now();
      // The phone may have frozen the connection while the tab was hidden: stop waiting and offer Continue.
      if (busyRef.current && Date.now() - lastProgress.current > 6000) {
        void chat.stop();
        setInterrupted(true);
      }
    };
    const onVis = () => back('visibility');
    const onFocus = () => back('focus');
    const onOnline = () => back('online');
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [chat]);

  // One silent retry when a network error shows up right after coming back from the background.
  useEffect(() => {
    if (!error || autoRetried.current || Date.now() - returnedAt.current > 10_000 || !NETWORK_ERR.test(error.message)) return;
    autoRetried.current = true;
    clearError();
    void regenerate();
  }, [error, clearError, regenerate]);

  /* ---------- side effects of finished answers ---------- */
  const prevBusy = useRef(false);
  useEffect(() => {
    if (prevBusy.current && !busy) {
      void apiRequest<{ ledger?: { key: string; until: number }[] }>('/api/health/models?mode=ledger').then((r) => r.data?.ledger && mergeServerLedger(r.data.ledger));
      if (settings.autoSpeak) {
        const last = [...messages].reverse().find((m) => m.role === 'assistant');
        const text = ((last?.parts ?? []) as unknown as PartLike[]).map((p) => (p.type === 'text' ? (p.text ?? '') : '')).join(' ');
        if (text) speak(text, settings.voiceLang);
      }
      haptic(settings.haptics, 12);
    }
    prevBusy.current = busy;
  }, [busy, messages, settings.autoSpeak, settings.voiceLang, settings.haptics]);

  useEffect(() => {
    if (incognito) return;
    for (const m of messages) {
      if (m.role !== 'assistant') continue;
      for (const p of m.parts as unknown as PartLike[]) {
        if (p.state !== 'output-available' || (p.type !== 'tool-whiteboardWrite' && p.type !== 'tool-notifyUser')) continue;
        const id = String(p.toolCallId ?? '');
        if (!id || handled.current.has(id)) continue;
        const out = p.output as ({ ok?: boolean; message?: string } & Partial<BoardOp>) | undefined;
        handled.current.add(id);
        if (!out?.ok) continue;
        if (p.type === 'tool-notifyUser') {
          if (out.message) app.notify(out.message);
          continue;
        }
        const op = (out.op === 'edit' ? { op: 'edit', find: String((out as { find?: string }).find ?? ''), replace: String((out as { replace?: string }).replace ?? '') } : { op: out.op === 'replace' ? 'replace' : 'append', text: String((out as { text?: string }).text ?? '') }) as BoardOp;
        let problem = '';
        app.setWhiteboard((cur) => {
          const r = applyBoardOp(cur, op);
          if (!r.ok) {
            problem = r.error;
            return cur;
          }
          return r.text;
        });
        app.notify(problem ? 'The agent could not update the whiteboard: ' + problem : 'The agent updated your whiteboard.');
      }
    }
  }, [messages, incognito, app]);

  /* ---------- thread actions ---------- */
  const [pendingTick, setPendingTick] = useState(0);
  const pendingFirst = useRef<{ id: string; text: string; agent?: AgentKey } | null>(null);

  // Leaving a chat saves its summary, when that is switched on in Settings.
  useEffect(() => () => void saveChatSummary(chat.id, chat.messages), [chat]);

  const newChat = useCallback(
    (opts?: { incognito?: boolean; id?: string; first?: { text: string; agent?: AgentKey } }) => {
      chat.stop();
      const inc = Boolean(opts?.incognito);
      setIncognito(inc);
      setRoute(null);
      setReplyTo(null);
      setInterrupted(false);
      ref.current.rotation = 0;
      const id = opts?.id ?? (inc ? 'incognito-' : '') + newId();
      // sent by the effect below once the new chat is the active one
      pendingFirst.current = opts?.first ? { id, ...opts.first } : null;
      setChat(makeChat(id, []));
    },
    [chat, makeChat],
  );

  const openThread = useCallback(
    async (id: string, then?: { text: string; agent?: AgentKey }) => {
      chat.stop();
      // `then` is sent by the pendingFirst effect; the tick runs it when this chat is already open
      pendingFirst.current = then ? { id, ...then } : null;
      if (then && chat.id === id) return setPendingTick((n) => n + 1);
      const msgs = await loadThread(id);
      // Tool results in a reopened chat already happened. Mark them handled so they are not applied again.
      for (const m of msgs) for (const p of m.parts as unknown as PartLike[]) if (p.toolCallId) handled.current.add(String(p.toolCallId));
      setIncognito(false);
      setRoute(null);
      setReplyTo(null);
      setInterrupted(false);
      const meta = threadsRef.current.find((t) => t.id === id);
      if (meta?.agent && (meta.agent in AGENTS || ref.current.settings.customAgents.some((c) => c.id === meta.agent))) setAgent(meta.agent as AgentKey);
      setChat(makeChat(id, msgs));
    },
    [chat, makeChat],
  );

  const handleEnv = useCallback(
    async (name: string, value: string) => {
      const r = await apiRequest<{ masked?: Record<string, string>; redeploy?: { ok: boolean; detail: string } | null }>('/api/settings', { method: 'POST', body: { vars: { [name]: value }, redeploy: true } });
      if (!r.ok) return app.notify('Could not save ' + name + ': ' + r.message);
      const dep = r.data?.redeploy;
      app.notify('Saved ' + name + ' = ' + (r.data?.masked?.[name] ?? '********') + ' to Vercel. ' + (dep ? (dep.ok ? 'Redeploy started (about a minute).' : 'Redeploy failed: ' + dep.detail) : 'Redeploy to activate.'));
    },
    [app],
  );

  /** Commands that change app state instead of going to a model. */
  const runCommand = useCallback(
    async (cmd: ChatCommand) => {
      if (cmd.kind === 'last-chat') {
        const other = [...threadsRef.current].filter((t) => t.id !== chat.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (!other) return app.notify('There is no other saved chat yet.');
        await openThread(other.id);
        router.push('/');
        return app.notify('Switched to your last chat: ' + other.title);
      }
      if (cmd.kind === 'find-chat') {
        const words = cmd.query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
        const hit = [...threadsRef.current]
          .filter((t) => t.id !== chat.id)
          .filter((t) => words.every((w) => (t.title + ' ' + (t.preview ?? '')).toLowerCase().includes(w)))
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (!hit) return app.notify('No saved chat matches "' + cmd.query + '".');
        await openThread(hit.id);
        router.push('/');
        return app.notify('Opened chat: ' + hit.title);
      }
      if (cmd.kind === 'primary') {
        const base = effectiveChain(cmd.agent, ref.current.settings.chains[cmd.agent]);
        const order = [cmd.model.key, ...base.filter((k) => k !== cmd.model.key)];
        app.setSetting('chains', { ...ref.current.settings.chains, [cmd.agent]: order });
        return app.notify(cmd.model.label + ' is now #1 for ' + AGENTS[cmd.agent].name + '. New order starts: ' + order.slice(0, 3).map((k) => MODEL_BY_KEY[k]?.label ?? k).join(' > ') + '. Saved on this device and Drive.');
      }
      if (cmd.kind === 'model-unknown') return app.notify('I could not find "' + cmd.text + '". Try a name like Gemini 4 Hydrogen, GPT-OSS 120B or Qwen 3.8 27B, optionally followed by an agent (for example researcher).');
      if (cmd.kind === 'profile') router.push('/settings#profile');
    },
    [app, chat.id, openThread, router],
  );

  /* ---------- sending ---------- */
  const send = useCallback(
    async (rawText: string, attachments: Attachment[] = [], opts?: { agent?: AgentKey }) => {
      const applied = applyCommands(rawText.trim(), ref.current.settings.commands);
      const text = applied.builtin ? applied.text.trim() : rawText.trim();
      // A secret must never reach an AI model, even when the user turned /env off or renamed it.
      if (!applied.builtin && /^\/env\s+[A-Za-z_][A-Za-z0-9_]*\s*=/i.test(text)) return app.notify('The /env command is turned off or renamed in Settings > Slash commands, so this was NOT sent anywhere.');
      const env = applied.builtin ? text.match(/^\/env\s+([A-Za-z_][A-Za-z0-9_]*)=([\s\S]+)$/) : null;
      if (env) return handleEnv(env[1].toUpperCase(), env[2].trim());
      if (applied.builtin && text === '/memory') return app.notify(facts.length ? 'Memory: ' + facts.map((f) => f.fact).join(' | ') : 'Memory is empty.');
      if (applied.builtin && text === '/clear') return newChat();
      if (applied.builtin && text === '/incognito') return newChat({ incognito: true });
      if (!text && attachments.length === 0) return;
      if (attachments.length === 0 && applied.builtin) {
        const cmd = parseCommand(text, isBuiltinAgent(ref.current.agent) ? ref.current.agent : 'auto');
        if (cmd) return runCommand(cmd);
      }

      if (!ref.current.incognito && ref.current.settings.memoryEnabled) {
        const learned = learnFromMessage(text, ref.current.profile);
        if (learned) {
          app.setProfile(learned.profile);
          app.notify('Noted: ' + learned.note);
        }
      }

      if (opts?.agent) {
        ref.current.agent = opts.agent;
        setAgent(opts.agent);
      }
      const parts: PartLike[] = [];
      parts.push({ type: 'text', text: text || 'Please look at the attached file' + (attachments.length > 1 ? 's' : '') + ' and summarise the key points.' });
      const reply = ref.current.replyTo;
      if (reply) {
        parts.push({ type: 'text', text: replyTextPart(reply.role, reply.snippet) });
        setReplyTo(null);
      }
      for (const a of attachments) {
        if ((a.kind === 'image' || a.kind === 'pdf') && a.dataUrl) parts.push({ type: 'file', mediaType: a.mediaType, url: a.dataUrl, filename: a.name });
        else if (a.text !== undefined) parts.push({ type: 'text', text: fileTextPart(a) });
      }
      ref.current.rotation = 0;
      autoRetried.current = false;
      setInterrupted(false);
      clearError();
      haptic(ref.current.settings.haptics);
      await sendMessage({ parts } as never);
    },
    [app, clearError, facts, handleEnv, newChat, runCommand, sendMessage],
  );

  useEffect(() => {
    const p = pendingFirst.current;
    if (!p || p.id !== chat.id) return;
    pendingFirst.current = null;
    void send(p.text, undefined, { agent: p.agent });
  }, [chat.id, send, pendingTick]);

  const edit = useCallback(
    async (messageId: string, text: string) => {
      const m = messages.find((x) => x.id === messageId);
      if (!m || !text.trim()) return;
      const parts = [...(m.parts as unknown as PartLike[])];
      const i = parts.findIndex((p) => p.type === 'text' && !isMarkerText(p.text ?? ''));
      if (i >= 0) parts[i] = { ...parts[i], text: text.trim() };
      else parts.unshift({ type: 'text', text: text.trim() });
      ref.current.rotation = 0;
      autoRetried.current = false;
      setInterrupted(false);
      clearError();
      await sendMessage({ parts, messageId } as never);
    },
    [clearError, messages, sendMessage],
  );

  const retry = useCallback(
    (messageId?: string, another?: boolean) => {
      ref.current.rotation = another ? ref.current.rotation + 1 : 0;
      autoRetried.current = false;
      setInterrupted(false);
      clearError();
      void regenerate(messageId ? { messageId } : undefined);
    },
    [clearError, regenerate],
  );

  /** Continue after an interruption: replaces the partial reply, never adds a second user turn. */
  const resume = useCallback(() => {
    setInterrupted(false);
    autoRetried.current = true;
    clearError();
    void regenerate();
  }, [clearError, regenerate]);

  const remove = useCallback(
    (messageId: string) => {
      const i = messages.findIndex((m) => m.id === messageId);
      if (i < 0) return;
      const drop = new Set([messageId]);
      if (messages[i].role === 'user' && messages[i + 1]?.role === 'assistant') drop.add(messages[i + 1].id);
      setMessages(messages.filter((m) => !drop.has(m.id)));
    },
    [messages, setMessages],
  );

  const branch = useCallback(
    async (messageId: string) => {
      const i = messages.findIndex((m) => m.id === messageId);
      if (i < 0) return;
      const copy = JSON.parse(JSON.stringify(messages.slice(0, i + 1))) as UIMessage[];
      const id = newId();
      const parent = chat.id;
      if (!incognito) {
        branchOf.current[id] = parent;
        const title = 'Branch: ' + (threadsRef.current.find((t) => t.id === parent)?.title ?? titleFrom(copy));
        await storage.save(threadKey(id), compactForSave(copy));
        const meta: ThreadMeta = { id, title: title.slice(0, 60), updatedAt: Date.now(), preview: previewFrom(copy), agent, branchOf: parent };
        const next = [meta, ...threadsRef.current];
        setThreads(next);
        await storage.save(THREAD_INDEX_KEY, next);
      }
      chat.stop();
      setChat(makeChat(id, copy));
      app.notify('Branched into a new chat. The original is unchanged.');
    },
    [agent, app, chat, incognito, makeChat, messages],
  );

  const deleteThread = useCallback(
    async (id: string) => {
      const next = threadsRef.current.filter((t) => t.id !== id);
      setThreads(next);
      await storage.remove(threadKey(id));
      await storage.save(THREAD_INDEX_KEY, next);
      if (id === chat.id) newChat();
    },
    [chat.id, newChat],
  );

  const renameThread = useCallback(async (id: string, title: string) => {
    const next = threadsRef.current.map((t) => (t.id === id ? { ...t, title: title.trim().slice(0, 60) || t.title } : t));
    setThreads(next);
    await storage.save(THREAD_INDEX_KEY, next);
  }, []);

  const pinThread = useCallback(async (id: string) => {
    const next = threadsRef.current.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t));
    setThreads(next);
    await storage.save(THREAD_INDEX_KEY, next);
  }, []);

  const deleteAllThreads = useCallback(async () => {
    for (const t of threadsRef.current) await storage.remove(threadKey(t.id));
    setThreads([]);
    await storage.save(THREAD_INDEX_KEY, []);
    newChat();
  }, [newChat]);

  const exportAll = useCallback(async () => {
    const out: { meta: ThreadMeta; messages: UIMessage[] }[] = [];
    for (const t of threadsRef.current) out.push({ meta: t, messages: await loadThread(t.id) });
    return JSON.stringify({ version: BACKUP_VERSION, exportedAt: new Date().toISOString(), app: 'Hybrid AI Agent', memory: facts, profile, threads: out }, null, 2);
  }, [facts, profile]);

  const importAll = useCallback(async (raw: string): Promise<{ chats: number; facts: string[] } | null> => {
    const backup = parseBackup(raw);
    if (!backup) return null;
    const add = await planRestore(backup, threadsRef.current, loadThread);
    for (const t of add) await storage.save(threadKey(t.meta.id), t.messages);
    const next = [...add.map((t) => t.meta), ...threadsRef.current];
    setThreads(next);
    await storage.save(THREAD_INDEX_KEY, next);
    return { chats: add.length, facts: backup.facts.filter((f) => !facts.some((x) => x.fact === f)) };
  }, [facts]);

  /* ---------- url hooks: PWA shortcut ---------- */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new') === '1') {
      newChat();
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (settings.incognitoDefault && messages.length === 0) setIncognito(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- contexts ---------- */
  const meta = useMemo<ChatMeta>(
    () => ({ status, error, busy, route, threadId: chat.id, incognito, agent, threads, replyTo, interrupted }),
    [status, error, busy, route, chat.id, incognito, agent, threads, replyTo, interrupted],
  );
  const msgCtx = useMemo<ChatMessagesCtx>(() => ({ messages }), [messages]);

  const impl: ChatActions = {
    send,
    edit,
    retry,
    branch,
    remove,
    stop: () => {
      setInterrupted(false);
      void stop();
    },
    clearError,
    decide: (approvalId, approved) => void addToolApprovalResponse({ id: approvalId, approved }),
    newChat,
    openThread,
    deleteThread,
    renameThread,
    pinThread,
    deleteAllThreads,
    exportAll,
    importAll,
    setAgent,
    setReplyTo,
    resume,
    dismissInterrupt: () => setInterrupted(false),
  };
  const liveRef = useRef<ChatActions>(impl);
  liveRef.current = impl;
  const actions = useMemo<ChatActions>(
    () => Object.fromEntries(ACTION_KEYS.map((k) => [k, (...a: unknown[]) => (liveRef.current[k] as (...x: unknown[]) => unknown)(...a)])) as unknown as ChatActions,
    [],
  );

  return (
    <MetaContext.Provider value={meta}>
      <MessagesContext.Provider value={msgCtx}>
        <ActionsContext.Provider value={actions}>{children}</ActionsContext.Provider>
      </MessagesContext.Provider>
    </MetaContext.Provider>
  );
}

