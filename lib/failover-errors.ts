import { redactSecrets } from './security';

// Error kinds and classification for model failover (split out of failover.ts, T05).
/** billing = the provider wants credit or a payment method (never free for this key); invalid = the provider rejected the request itself (do not retry the same thing). */
export type ErrorKind = 'quota' | 'auth' | 'model' | 'overloaded' | 'network' | 'timeout' | 'billing' | 'invalid' | 'other';

export interface ModelErrorInfo {
  kind: ErrorKind;
  message: string;
  retryAfterMs: number;
  /** quota only: a per-minute throttle clears fast, a daily quota does not. */
  window: 'minute' | 'day' | null;
}

/* --------------------------- error classification --------------------------- */

function collectText(e: unknown, depth = 0): string[] {
  if (depth > 3 || e === null || e === undefined) return [];
  if (typeof e === 'string') return [e];
  if (typeof e !== 'object') return [String(e)];
  const o = e as { message?: unknown; responseBody?: unknown; cause?: unknown; lastError?: unknown; errors?: unknown };
  const out: string[] = [];
  if (typeof o.message === 'string') out.push(o.message);
  if (typeof o.responseBody === 'string') out.push(o.responseBody);
  out.push(...collectText(o.cause, depth + 1), ...collectText(o.lastError, depth + 1));
  if (Array.isArray(o.errors)) for (const x of o.errors) out.push(...collectText(x, depth + 1));
  return out;
}

function statusOf(e: unknown, depth = 0): number | null {
  if (depth > 3 || typeof e !== 'object' || e === null) return null;
  const o = e as { statusCode?: unknown; status?: unknown; cause?: unknown; lastError?: unknown; errors?: unknown };
  if (typeof o.statusCode === 'number') return o.statusCode;
  if (typeof o.status === 'number') return o.status;
  for (const n of [o.cause, o.lastError, ...(Array.isArray(o.errors) ? o.errors : [])]) {
    const s = statusOf(n, depth + 1);
    if (s !== null) return s;
  }
  return null;
}

function parseRetryAfterMs(text: string): number {
  const delay = text.match(/retryDelay"?\s*:\s*"?(\d+(?:\.\d+)?)s/i);
  if (delay) return Math.round(Number(delay[1]) * 1000);
  const phrase = text.match(/(?:retry|try again)[^0-9]{0,24}in\s+((?:\d+(?:\.\d+)?\s*[hms]\s*)+)/i);
  if (!phrase) return 0;
  let ms = 0;
  for (const part of phrase[1].matchAll(/(\d+(?:\.\d+)?)\s*([hms])/gi)) {
    const n = Number(part[1]);
    const unit = part[2].toLowerCase();
    ms += unit === 'h' ? n * 3600000 : unit === 'm' ? n * 60000 : n * 1000;
  }
  return Math.round(ms);
}

export function classifyModelError(e: unknown): ModelErrorInfo {
  const text = collectText(e).join(' | ');
  const status = statusOf(e);
  let kind: ErrorKind = 'other';
  if (e instanceof Error && e.name === 'AttemptTimeout') kind = 'timeout';
  else if (e instanceof Error && e.name === 'EmptyResponse') kind = 'overloaded';
  else if (status === 402 || /insufficient (balance|funds|credit)|payment (method|required)|add (a )?(card|payment)|verify with a payment|out of credits?|credit balance|billing (details|account)/i.test(text)) kind = 'billing';
  else if (status === 413 && /tokens per minute|request too large/i.test(text)) kind = 'quota';
  else if (status === 429 || /quota|rate.?limit|resource_exhausted|too many requests/i.test(text)) kind = 'quota';
  else if (status === 401 || status === 403 || /api key|unauthori[sz]ed|forbidden|permission denied|invalid.{0,20}credential/i.test(text)) kind = 'auth';
  else if (status === 404 || /not found|no longer available|decommission|does not exist/i.test(text)) kind = 'model';
  else if ((status !== null && status >= 500) || /overload|unavailable|capacity/i.test(text)) kind = 'overloaded';
  else if (status === 400 || status === 422) kind = 'invalid';
  else if (/fetch failed|econn|enotfound|etimedout|timed out|network/i.test(text)) kind = 'network';
  const retryAfterMs = parseRetryAfterMs(text);
  let window: ModelErrorInfo['window'] = null;
  if (kind === 'quota') window = /per.?day|daily|PerDay/i.test(text) && !/per.?minute/i.test(text) ? 'day' : retryAfterMs > 10 * 60_000 ? 'day' : 'minute';
  return { kind, message: redactSecrets(text).slice(0, 600), retryAfterMs, window };
}

export function formatDuration(ms: number): string {
  const total = Math.max(1, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm ' + s + 's';
  return s + 's';
}

export function describeShort(info: ModelErrorInfo): string {
  switch (info.kind) {
    case 'quota':
      return info.window === 'day' ? 'daily free quota used up' : 'rate limit hit' + (info.retryAfterMs > 0 ? ' (retry in ' + formatDuration(info.retryAfterMs) + ')' : '');
    case 'billing':
      return 'needs credit or a payment method (not free for this key)';
    case 'invalid':
      return 'provider rejected the request';
    case 'auth':
      return 'API key rejected';
    case 'model':
      return 'model not available';
    case 'overloaded':
      return 'provider overloaded';
    case 'timeout':
      return 'took too long to start';
    case 'network':
      return 'network error';
    default:
      return info.message.slice(0, 140) || 'unknown error';
  }
}

export class FailoverError extends Error {
  failures: string[];
  constructor(failures: string[]) {
    const hint = process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY ? '' : ' Add both a free GROQ_API_KEY and GEMINI_API_KEY so there are two providers to fail over to.';
    super('No AI model could answer right now. ' + failures.join(' | ') + '.' + hint + ' The Health page shows which key or limit is the problem; fix it or wait, then send your message again.');
    this.name = 'FailoverError';
    this.failures = failures;
  }
}

