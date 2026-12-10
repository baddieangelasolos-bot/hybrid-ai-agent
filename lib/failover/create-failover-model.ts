import type { LanguageModel } from 'ai';
import { effortOptions } from './effort-options';
import { markFailure, markSuccess, cooldownRemaining, classifyModelError, describeShort } from './cooldown';
import type { ModelNode, FailoverOptions, StreamPart, ModelErrorInfo, AnyModel } from './types';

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

export class FailoverError extends Error {
  failures: string[];
  constructor(failures: string[]) {
    const hint = process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY ? '' : ' Add both a free GROQ_API_KEY and GEMINI_API_KEY so there are two providers to fail over to.';
    super('No AI model could answer right now. ' + failures.join(' | ') + '.' + hint);
    this.name = 'FailoverError';
    this.failures = failures;
  }
}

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
        return await Promise.race([reader.read(), idle]);
      } finally {
        clearTimeout(timer);
      }
    };

    const recover = async (error: unknown, mode: 'continue' | 'restart'): Promise<boolean> => {
      markFailure(nodes[current].key, classifyModelError(error));
      try {
        active.abort?.(error);
      } catch {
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