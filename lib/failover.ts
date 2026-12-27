import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { AGENTS, effectiveChain, type AgentId, type Effort } from './agents';
import { catalogHas, kickCatalogRefresh } from './catalog';
import { assertPublicUrl } from './safe-fetch';
import type { LocalBrain } from './localbrain';
import { MODEL_BY_KEY, localModelDef, providerConfigured, type ModelDef, PROVIDER_ENV } from './models';

import { FailoverError, classifyModelError, describeShort } from './failover-errors';
import { cooldownRemaining, markFailure, markSuccess } from './failover-ledger';

// The error and ledger parts live in their own files; everything is still exported from here.
export * from './failover-errors';
export * from './failover-ledger';

export interface ModelNode {
  def: ModelDef;
  key: string;
  label: string;
  create: () => LanguageModel;
}

/* ------------------------------- node factory ------------------------------- */

function isFreeModelId(id: string): boolean {
  return id.endsWith(':free') || id === 'kilo-auto/free' || id === 'openrouter/free';
}

let kiloKeyBlockedUntil = 0;

/**
 * Uses KILO_API_KEY when valid, and automatically falls back to Kilo's keyless
 * anonymous :free lane (no Authorization header) if the JWT is missing or returns 401.
 */
const kiloFetch: typeof fetch = async (input, init) => {
  const key = process.env.KILO_API_KEY?.trim();
  const headers = new Headers(init?.headers);
  if (key && Date.now() >= kiloKeyBlockedUntil) {
    headers.set('Authorization', 'Bearer ' + key);
  } else {
    headers.delete('Authorization');
  }
  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && headers.has('Authorization')) {
    kiloKeyBlockedUntil = Date.now() + 15 * 60_000;
    headers.delete('Authorization');
    return fetch(input, { ...init, headers });
  }
  return res;
};

/** SambaNova serves GLM at maximum reasoning by default (slow). Ask for low reasoning so the first token arrives in time. */
const sambaFetch: typeof fetch = async (input, init) => {
  try {
    if (typeof init?.body === 'string') {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      if (typeof body.model === 'string' && /^GLM/i.test(body.model) && body.reasoning_effort === undefined) {
        body.reasoning_effort = 'low';
        return fetch(input, { ...init, body: JSON.stringify(body) });
      }
    }
  } catch {
    /* not JSON: send unchanged */
  }
  return fetch(input, init);
};

/** Quick give-up when the local computer is off or asleep (only the connection phase; a running answer is not cut). */
const localFetch: typeof fetch = async (input, init) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 8000);
  const signal = init?.signal ? AbortSignal.any([init.signal, ac.signal]) : ac.signal;
  try {
    return await fetch(input, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
};

/** Local Brain model node. The address comes from the LOCAL_BRAIN_URL setting (never from chat input) and must be a public https address (your tunnel). */
function createLocalNode(name: string): ModelNode | null {
  const raw = process.env.LOCAL_BRAIN_URL?.trim();
  if (!raw) return null;
  let base: string;
  try {
    base = assertPublicUrl(raw).toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
  const def = localModelDef(name);
  const key = process.env.LOCAL_BRAIN_KEY?.trim() || 'local';
  return { def, key: def.key, label: 'Local / ' + name, create: () => createOpenAICompatible({ name: 'local', apiKey: key, baseURL: base, fetch: localFetch }).chatModel(name) };
}

function createNode(def: ModelDef): ModelNode | null {
  if (def.provider !== 'kilo' && !providerConfigured(def.provider)) return null;
  if ((def.provider === 'kilo' || def.provider === 'openrouter') && !isFreeModelId(def.id)) return null;
  if (def.provider === 'experimental' && !process.env.EXPERIMENTAL_LAB_BASE_URL?.trim()) return null;

  const providerName =
    def.provider === 'gemini' ? 'Gemini' :
    def.provider === 'groq' ? 'Groq' :
    def.provider === 'kilo' ? 'Kilo' :
    def.provider === 'mistral' ? 'Mistral' :
    def.provider === 'deepseek' ? 'DeepSeek' :
    def.provider === 'sambanova' ? 'SambaNova' :
    def.provider === 'nvidia' ? 'NVIDIA' :
    def.provider === 'experimental' ? 'Lab' : 'OpenRouter';
  const label = providerName + ' / ' + def.label;

  let create: () => LanguageModel;
  if (def.provider === 'groq') {
    create = () => createGroq({ apiKey: process.env.GROQ_API_KEY as string })(def.id);
  } else if (def.provider === 'gemini') {
    create = () => createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY as string })(def.id);
  } else if (def.provider === 'mistral' || def.provider === 'deepseek' || def.provider === 'sambanova' || def.provider === 'experimental' || def.provider === 'nvidia') {
    const base =
      def.provider === 'mistral' ? 'https://api.mistral.ai/v1' :
      def.provider === 'deepseek' ? 'https://api.deepseek.com' :
      def.provider === 'sambanova' ? 'https://api.sambanova.ai/v1' :
      def.provider === 'nvidia' ? 'https://integrate.api.nvidia.com/v1' :
      (process.env.EXPERIMENTAL_LAB_BASE_URL as string).trim().replace(/\/+$/, '');
    const modelId = def.id;
    create = () => createOpenAICompatible({ name: def.provider, apiKey: process.env[PROVIDER_ENV[def.provider]] as string, baseURL: base, ...(def.provider === 'sambanova' ? { fetch: sambaFetch } : {}) }).chatModel(modelId);
  } else if (def.provider === 'kilo') {
    create = () =>
      createOpenAICompatible({
        name: 'kilo',
        apiKey: 'kilo-free',
        baseURL: 'https://ai-gateway.kilo.ai/api/v1',
        fetch: kiloFetch,
      }).chatModel(def.id);
  } else {
    const id = process.env.OPENROUTER_MODEL?.trim() || def.id;
    if (!isFreeModelId(id)) return null;
    create = () => createOpenAICompatible({ name: 'openrouter', apiKey: process.env.OPENROUTER_API_KEY as string, baseURL: 'https://openrouter.ai/api/v1' }).chatModel(id);
  }
  return { def, key: def.key, label, create };
}

/* ------------------------------- chain builder ------------------------------- */

export interface ChainRequest {
  agent: AgentId;
  vision?: boolean;
  docs?: boolean;
  tools?: boolean;
  /** Estimated input tokens (instructions + tools + history). */
  estTokens?: number;
  /** "Try another model": skip this many healthy models at the front. */
  rotation?: number;
  /** User-saved fallback order for this agent (model keys). */
  order?: string[];
  /** Use `order` exactly as given (custom agents): no built-in models appended, no AGENT_PRIMARY_* override. */
  exact?: boolean;
  /** Provider ids the user switched off: their models are never used. */
  disabled?: string[];
  /** Local Brain: when enabled these models are asked FIRST; when off the local endpoint is never contacted. */
  local?: LocalBrain;
}

export interface Chain {
  nodes: ModelNode[];
  skipped: { key: string; why: string }[];
}

export function getChain(req: ChainRequest): Chain {
  kickCatalogRefresh();
  void AGENTS[req.agent];
  const skipped: Chain['skipped'] = [];
  const keys = req.exact ? (req.order ?? []).filter((k, i, a) => a.indexOf(k) === i) : [...effectiveChain(req.agent, req.order)];
  const primaryGemini = process.env.AGENT_PRIMARY_GEMINI?.trim();
  const primaryGroq = process.env.AGENT_PRIMARY_GROQ?.trim();
  const override = req.exact ? undefined : req.agent === 'auto' ? primaryGroq && 'groq:' + primaryGroq : primaryGemini && 'gemini:' + primaryGemini;
  if (override && MODEL_BY_KEY[override]) keys.unshift(override);

  const nodes: ModelNode[] = [];
  // Local Brain OFF = nothing below ever touches the local endpoint. ON = the local models go first.
  if (req.local?.enabled) {
    for (const name of req.local.models) {
      const n = createLocalNode(name);
      if (n) nodes.push(n);
      else skipped.push({ key: 'local:' + name, why: 'Local Brain address (LOCAL_BRAIN_URL) is not set or is not a public https address' });
    }
  }
  for (const key of [...new Set(keys)]) {
    const def = MODEL_BY_KEY[key];
    if (!def) continue;
    if (req.disabled?.includes(def.provider)) {
      skipped.push({ key, why: 'provider switched off' });
      continue;
    }
    if (def.provider !== 'kilo' && !providerConfigured(def.provider)) {
      skipped.push({ key, why: 'no API key' });
      continue;
    }
    if (req.vision && !def.vision) {
      skipped.push({ key, why: 'no image input' });
      continue;
    }
    if (req.docs && !def.docs) {
      skipped.push({ key, why: 'no PDF/audio input' });
      continue;
    }
    if (req.tools && !def.tools) {
      skipped.push({ key, why: 'no tool calling' });
      continue;
    }
    if (!catalogHas(def.provider, def.id)) {
      skipped.push({ key, why: 'not in provider catalog' });
      continue;
    }
    if (def.inTpm && req.estTokens && req.estTokens + Math.min(def.maxOut, 1500) > def.inTpm) {
      skipped.push({ key, why: 'request too large for its free per-minute limit' });
      continue;
    }
    const node = createNode(def);
    if (node) nodes.push(node);
  }

  const healthy = nodes.filter((n) => cooldownRemaining(n.key) === 0);
  const cooled = nodes.filter((n) => cooldownRemaining(n.key) > 0);
  // Local models always stay at the front while they answer; the rotation only shuffles the cloud models behind them.
  const localHealthy = healthy.filter((n) => n.def.provider === 'local');
  const cloudHealthy = healthy.filter((n) => n.def.provider !== 'local');
  const r = Number.isFinite(req.rotation) && cloudHealthy.length > 1 ? Math.abs(Math.floor(req.rotation as number)) % cloudHealthy.length : 0;
  return { nodes: [...localHealthy, ...cloudHealthy.slice(r), ...cloudHealthy.slice(0, r), ...cooled], skipped };
}

/* ------------------------------ call-time options ------------------------------ */

function effortOptions(def: ModelDef, effort: Effort): Record<string, Record<string, unknown>> | null {
  switch (def.reasoning) {
    case 'gemini':
      return { google: { thinkingConfig: { thinkingLevel: effort === 'minimal' ? 'low' : effort } } };
    case 'gpt-oss':
      return { groq: { reasoningEffort: effort === 'minimal' ? 'low' : effort } };
    case 'qwen':
      return { groq: { reasoningEffort: effort === 'high' || effort === 'medium' ? 'default' : 'none' } };
    default:
      return null;
  }
}

type StreamPart = Record<string, unknown>;
type AnyModel = {
  doStream: (options: Record<string, unknown>) => Promise<{ stream: ReadableStream<StreamPart>; response?: { headers?: Record<string, string> } } & Record<string, unknown>>;
  doGenerate: (options: Record<string, unknown>) => Promise<Record<string, unknown> & { response?: { headers?: Record<string, string> } }>;
} & Record<string, unknown>;

/** Chunks that prove the model is alive. Everything before them is only protocol bookkeeping. */
function isSubstantive(part: StreamPart): boolean {
  const t = part.type;
  return t === 'text-delta' || t === 'reasoning-delta' || t === 'tool-input-start' || t === 'tool-call' || t === 'finish' || t === 'error' || t === 'file';
}

function timeoutError(ms: number): Error {
  const e = new Error('No output within ' + Math.round(ms / 1000) + 's');
  e.name = 'AttemptTimeout';
  return e;
}

async function openStream(model: AnyModel, options: Record<string, unknown>, ttftMs: number, outer: AbortSignal | undefined) {
  const ac = new AbortController();
  const onOuter = () => ac.abort(outer?.reason);
  outer?.addEventListener('abort', onOuter, { once: true });
  const timer = setTimeout(() => ac.abort(timeoutError(ttftMs)), ttftMs);
  try {
    const res = await model.doStream({ ...options, abortSignal: ac.signal });
    const reader = res.stream.getReader();
    const buffered: StreamPart[] = [];
    let finished = false;
    for (;;) {
      const next = await reader.read();
      if (next.done) {
        finished = true;
        break;
      }
      buffered.push(next.value);
      if (isSubstantive(next.value)) {
        if (next.value.type === 'error') throw (next.value as { error?: unknown }).error ?? new Error('Model stream error');
        break;
      }
    }
    // A reply that ends without any text or tool call is a silent failure: fail over instead of showing nothing.
    const sawContent = buffered.some((b) => b.type === 'text-delta' || b.type === 'reasoning-delta' || b.type === 'tool-input-start' || b.type === 'tool-call' || b.type === 'file');
    if (!sawContent) {
      const e = new Error('The model returned an empty reply');
      e.name = 'EmptyResponse';
      void reader.cancel().catch(() => undefined);
      throw e;
    }
    clearTimeout(timer);
    const stream = new ReadableStream<StreamPart>({
      start(controller) {
        for (const b of buffered) controller.enqueue(b);
        if (finished) controller.close();
      },
      async pull(controller) {
        if (finished) return;
        const n = await reader.read();
        if (n.done) controller.close();
        else controller.enqueue(n.value);
      },
      cancel(reason) {
        return reader.cancel(reason);
      },
    });
    return { ...res, stream, abort: (reason?: unknown) => ac.abort(reason) };
  } catch (e) {
    clearTimeout(timer);
    if (ac.signal.aborted && !outer?.aborted) {
      const reason = ac.signal.reason as unknown;
      if (reason instanceof Error && reason.name === 'AttemptTimeout') throw reason;
    }
    throw e;
  }
}

export interface FailoverOptions {
  effort: Effort;
  ttftMs: number;
  /** Silence allowed between chunks after the first one (default: the larger of 25 s and ttftMs). */
  idleMs?: number;
  /** Longest a model may only "think" before writing anything (default 60 s). */
  thinkMs?: number;
  /** Called with the node that finally answered. */
  onModel?: (node: ModelNode) => void;
}

/**
 * One language model that transparently fails over to the next one when a call is rejected,
 * hits a quota, or produces nothing for too long. Reasoning effort is set per model here.
 */
export function createFailoverModel(nodes: ModelNode[], opts: FailoverOptions): LanguageModel {
  if (nodes.length === 0) throw new Error('No AI model is configured for this request.');
  const models = nodes.map((n) => n.create() as unknown as AnyModel);

  const buildOptions = (node: ModelNode, options: Record<string, unknown>): Record<string, unknown> => {
    const eff = effortOptions(node.def, opts.effort);
    const base = (options.providerOptions ?? {}) as Record<string, Record<string, unknown>>;
    const providerOptions = eff ? { ...base, ...Object.fromEntries(Object.entries(eff).map(([k, v]) => [k, { ...(base[k] ?? {}), ...v }])) } : base;
    const cap = options.maxOutputTokens as number | undefined;
    return { ...options, providerOptions, maxOutputTokens: Math.min(cap ?? node.def.maxOut, node.def.maxOut) };
  };

  const idleMs = opts.idleMs ?? Math.max(25_000, opts.ttftMs);

  /**
   * Keeps one unbroken answer when a model dies half way. Three situations are recovered:
   *  1. it fails AFTER writing some text: the next healthy model continues exactly where it stopped;
   *  2. it fails while only THINKING (no text, no tool call yet): the next healthy model restarts the
   *     request from the original prompt (the half-finished thinking is closed first);
   *  3. it goes silent for too long, or the connection closes without a finish signal: treated as a failure.
   */
  const guardStream = (first: { stream: ReadableStream<StreamPart> } & Record<string, unknown>, startIdx: number, options: Record<string, unknown>) => {
    const outer = options.abortSignal as AbortSignal | undefined;
    let text = '';
    let textId = 'text-0';
    let sawTool = false;
    let sawFinish = false;
    let sawFile = false;
    let failed = false;
    let current = startIdx;
    let continued = false;
    let restarted = false;
    let active = first as { stream: ReadableStream<StreamPart>; abort?: (reason?: unknown) => void };
    let reader = first.stream.getReader();
    const openReasoning = new Set<string>();

    // Thinking counts as life for the idle timer, so it needs its own limit or a model can think forever.
    const thinkMs = opts.thinkMs ?? 60_000;
    let thinkingFor = reader;
    let since = Date.now();
    let wrote = false;

    const readWithIdle = async (): Promise<ReadableStreamReadResult<StreamPart>> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const idle = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('No output for ' + Math.round(idleMs / 1000) + 's while answering');
          err.name = 'AttemptTimeout';
          reject(err);
        }, idleMs);
      });
      try {
        if (thinkingFor !== reader) { thinkingFor = reader; since = Date.now(); wrote = false; }
        const got = await Promise.race([reader.read(), idle]);
        const type = got.done ? '' : got.value.type;
        if (type === 'text-delta' || type === 'tool-input-start' || type === 'tool-input-delta' || type === 'tool-call' || type === 'file' || type === 'finish') wrote = true;
        if (!wrote && type === 'reasoning-delta' && Date.now() - since > thinkMs) {
          const err = new Error('Only thinking for ' + Math.round(thinkMs / 1000) + 's');
          err.name = 'AttemptTimeout';
          throw err;
        }
        return got;
      } finally {
        clearTimeout(timer);
      }
    };

    /** Moves to the next healthy model. Returns false when none could take over. */
    const recover = async (error: unknown, mode: 'continue' | 'restart'): Promise<boolean> => {
      markFailure(nodes[current].key, classifyModelError(error));
      try {
        active.abort?.(error);
      } catch {
        /* already closed */
      }
      void reader.cancel().catch(() => undefined);
      for (let j = current + 1; j < models.length; j++) {
        if (cooldownRemaining(nodes[j].key) > 0) continue;
        try {
          const base = buildOptions(nodes[j], options);
          const callOptions =
            mode === 'continue'
              ? {
                  ...base,
                  prompt: [
                    ...((options.prompt as unknown[]) ?? []),
                    { role: 'assistant', content: [{ type: 'text', text }] },
                    { role: 'user', content: [{ type: 'text', text: 'Continue your previous answer exactly where it stopped. Do not repeat or summarize anything you already wrote.' }] },
                  ],
                }
              : base;
          const next = await openStream(models[j], callOptions, opts.ttftMs, outer);
          reader = next.stream.getReader();
          active = next as typeof active;
          current = j;
          if (mode === 'continue') continued = true;
          else restarted = true;
          opts.onModel?.(nodes[j]);
          return true;
        } catch (e2) {
          markFailure(nodes[j].key, classifyModelError(e2));
        }
      }
      return false;
    };

    const stream = new ReadableStream<StreamPart>({
      async pull(controller) {
        if (failed) {
          controller.close();
          return;
        }
        for (;;) {
          let part: StreamPart;
          let synthetic = false;
          try {
            const r = await readWithIdle();
            if (r.done) {
              if (sawFinish || sawTool || outer?.aborted) {
                controller.close();
                return;
              }
              const err = new Error('Network stream closed before the model finished');
              err.name = 'PrematureClose';
              part = { type: 'error', error: err };
              synthetic = true;
            } else {
              part = r.value;
            }
          } catch (e) {
            part = { type: 'error', error: e };
            synthetic = true;
          }
          // A finish with no text, no tool call and no file is a silent failure (for example it only "thought").
          if (part.type === 'finish' && text.length === 0 && !sawTool && !sawFile && !outer?.aborted) {
            const err = new Error('The model finished without writing an answer');
            err.name = 'EmptyResponse';
            part = { type: 'error', error: err };
            synthetic = true;
          }
          const type = String(part.type);
          if (type === 'error' && !sawTool && !outer?.aborted) {
            const mode = text.length > 0 ? 'continue' : 'restart';
            if (await recover(part.error, mode)) {
              if (mode === 'restart') {
                for (const id of openReasoning) controller.enqueue({ type: 'reasoning-end', id } as StreamPart);
                openReasoning.clear();
              }
              continue;
            }
          }
          if (type === 'error' && synthetic) failed = true;
          if ((continued || restarted) && (type === 'stream-start' || type === 'response-metadata')) continue;
          if (continued && type === 'text-start') continue;
          if (type === 'finish') sawFinish = true;
          if (type === 'file') sawFile = true;
          if (type === 'reasoning-start') openReasoning.add(String(part.id ?? 'reasoning-0'));
          if (type === 'reasoning-end') openReasoning.delete(String(part.id ?? 'reasoning-0'));
          if (type === 'text-start') textId = String(part.id ?? textId);
          if (type === 'text-delta') text += String(part.delta ?? part.textDelta ?? '');
          if (type === 'tool-input-start' || type === 'tool-call') sawTool = true;
          if (continued && (type === 'text-delta' || type === 'text-end')) part = { ...part, id: textId };
          controller.enqueue(part);
          return;
        }
      },
      cancel(reason) {
        try {
          active.abort?.(reason);
        } catch {
          /* already closed */
        }
        return reader.cancel(reason);
      },
    });
    return { ...first, stream };
  };

  const run = async (method: 'doStream' | 'doGenerate', options: Record<string, unknown>): Promise<unknown> => {
    const failures: string[] = [];
    const outer = options.abortSignal as AbortSignal | undefined;
    for (let i = 0; i < models.length; i++) {
      const node = nodes[i];
      const eff = effortOptions(node.def, opts.effort);
      const merge = (useEffort: boolean): Record<string, unknown> => {
        const base = (options.providerOptions ?? {}) as Record<string, Record<string, unknown>>;
        const providerOptions =
          useEffort && eff ? { ...base, ...Object.fromEntries(Object.entries(eff).map(([k, v]) => [k, { ...(base[k] ?? {}), ...v }])) } : base;
        const cap = options.maxOutputTokens as number | undefined;
        return { ...options, providerOptions, maxOutputTokens: Math.min(cap ?? node.def.maxOut, node.def.maxOut) };
      };
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const callOptions = merge(attempt === 0);
          let result: unknown;
          if (method === 'doStream') {
            result = guardStream(await openStream(models[i], callOptions, opts.ttftMs, outer), i, options);
          } else {
            const limit = AbortSignal.timeout(Math.max(opts.ttftMs, 60000));
            result = await models[i].doGenerate({ ...callOptions, abortSignal: outer ? AbortSignal.any([outer, limit]) : limit });
          }
          markSuccess(node.key, (result as { response?: { headers?: Record<string, string> } }).response?.headers);
          opts.onModel?.(node);
          return result;
        } catch (e) {
          if (outer?.aborted) throw e;
          const info = classifyModelError(e);
          // Some models reject a thinking option they do not support: retry once without it.
          if (attempt === 0 && eff && info.kind === 'other' && /thinking|reasoning/i.test(info.message)) continue;
          markFailure(node.key, info);
          failures.push(node.label + ': ' + describeShort(info));
          console.error('[failover]', node.label, info.kind, info.message.slice(0, 300));
          break;
        }
      }
    }
    throw new FailoverError(failures);
  };

  return new Proxy(models[0], {
    get(target, prop) {
      if (prop === 'doStream') return (options: Record<string, unknown>) => run('doStream', options);
      if (prop === 'doGenerate') return (options: Record<string, unknown>) => run('doGenerate', options);
      if (prop === 'modelId') return 'failover:' + nodes.map((n) => n.def.id).join(',');
      const value = Reflect.get(target, prop) as unknown;
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  }) as unknown as LanguageModel;
}
