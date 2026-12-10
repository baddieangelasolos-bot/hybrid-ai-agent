import { MODEL_BY_KEY, providerConfigured, type ModelDef, type Provider, PROVIDER_ENV, PROVIDER_LABEL, PROVIDER_PRIORITY } from '../models';
import { catalogHas, type Catalog } from '../catalog';
import { redactSecrets } from '../security';
import type { ErrorKind, LedgerEntry, ModelErrorInfo, ProviderHealth, RateInfo } from './types';

const ledger = new Map<string, LedgerEntry>();

function entry(key: string): LedgerEntry {
  let e = ledger.get(key);
  if (!e) {
    e = { key, until: 0, kind: null, window: null, message: '' };
    ledger.set(key, e);
  }
  return e;
}

function msUntilPacificMidnight(): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0) % 24;
  const secondsToday = get('hour') * 3600 + get('minute') * 60 + get('second');
  return Math.max(60_000, (86400 - secondsToday) * 1000 + 30_000);
}

function cooldownMs(def: ModelDef, info: ModelErrorInfo): number {
  switch (info.kind) {
    case 'quota':
      if (info.window === 'day' && info.retryAfterMs === 0) return def.provider === 'gemini' ? msUntilPacificMidnight() : 6 * 3600_000;
      return Math.min(info.retryAfterMs > 0 ? info.retryAfterMs + 1500 : 60_000, 24 * 3600_000);
    case 'auth':
    case 'model':
      return 30 * 60_000;
    case 'overloaded':
      return 45_000;
    case 'timeout':
      return 120_000;
    case 'network':
      return 20_000;
    default:
      return 0;
  }
}

export function markFailure(key: string, info: ModelErrorInfo): void {
  const def = MODEL_BY_KEY[key];
  const e = entry(key);
  e.lastFailAt = Date.now();
  e.message = info.message.slice(0, 300);
  e.kind = info.kind;
  e.window = info.window;
  const ms = def ? cooldownMs(def, info) : 0;
  if (ms > 0) e.until = Date.now() + ms;
}

export function markSuccess(key: string, headers?: Record<string, string> | Headers): void {
  const e = entry(key);
  e.lastOkAt = Date.now();
  e.until = 0;
  e.kind = null;
  e.window = null;
  if (headers) {
    const get = (n: string) => (headers instanceof Headers ? headers.get(n) : headers[n]);
    const num = (v: string | null | undefined) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
    const remReq = num(get('x-ratelimit-remaining-requests'));
    const remTok = num(get('x-ratelimit-remaining-tokens'));
    if (remReq !== undefined || remTok !== undefined) {
      e.rate = { remReq, limReq: num(get('x-ratelimit-limit-requests')), remTok, limTok: num(get('x-ratelimit-limit-tokens')), at: Date.now() };
    }
  }
}

export function cooldownRemaining(key: string): number {
  const e = ledger.get(key);
  if (!e || e.until <= Date.now()) return 0;
  return e.until - Date.now();
}

export function ledgerSnapshot(): LedgerEntry[] {
  return [...ledger.values()].map((e) => ({ ...e, until: e.until > Date.now() ? e.until : 0 }));
}

export function getProviderHealth(catalogs?: Map<Provider, Catalog>): ProviderHealth[] {
  const health: ProviderHealth[] = [];
  const now = Date.now();
  
  for (const provider of PROVIDER_PRIORITY) {
    const configured = providerConfigured(provider);
    const catalog = catalogs?.get(provider);
    const catalogOk = catalog?.status === 'ok' && catalog?.ids?.size && catalog.ids.size > 0;
    const freeModels = Object.values(MODEL_BY_KEY)
      .filter((m) => m.provider === provider && (m.id.endsWith(':free') || m.id === 'kilo-auto/free' || m.id === 'openrouter/free'))
      .filter((m) => catalogHas(provider, m.id)).length;
    
    let nextFailover: number | undefined;
    let rateLimitRemaining: number | undefined;
    let rateLimitLimit: number | undefined;
    
    for (const model of Object.values(MODEL_BY_KEY).filter((m) => m.provider === provider)) {
      const remaining = cooldownRemaining(model.key);
      if (remaining > 0 && (nextFailover === undefined || remaining < nextFailover)) {
        nextFailover = remaining;
      }
      const e = ledger.get(model.key);
      if (e?.rate) {
        if (e.rate.remReq !== undefined) {
          rateLimitRemaining = e.rate.remReq;
          rateLimitLimit = e.rate.limReq;
        }
      }
    }
    
    let healthy = false;
    let reason = '';
    
    if (!configured) {
      reason = PROVIDER_ENV[provider] + ' not set';
    } else if (!catalogOk) {
      reason = catalog?.status === 'bad-key' ? 'API key rejected' : catalog?.status === 'error' ? 'Catalog unavailable' : 'No free models in catalog';
    } else if (freeModels === 0) {
      reason = 'No free models available';
    } else {
      const hasHealthyModel = Object.values(MODEL_BY_KEY)
        .filter((m) => m.provider === provider && catalogHas(provider, m.id))
        .some((m) => cooldownRemaining(m.key) === 0);
      
      if (hasHealthyModel) {
        healthy = true;
        reason = 'Models available';
      } else {
        reason = 'All models in cooldown';
      }
    }
    
    health.push({
      id: provider,
      label: PROVIDER_LABEL[provider],
      configured,
      healthy,
      reason,
      freeModelCount: freeModels,
      nextFailover,
      rateLimitRemaining,
      rateLimitLimit,
    });
  }
  
  return health;
}

export function absorbClientCooldowns(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!MODEL_BY_KEY[key] || typeof value !== 'number') continue;
    if (value > Date.now() && value < Date.now() + 26 * 3600_000) {
      const e = entry(key);
      if (value > e.until) {
        e.until = value;
        e.kind = e.kind ?? 'quota';
        e.window = e.window ?? 'day';
      }
    }
  }
}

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
  else if (status === 413 && /tokens per minute|request too large/i.test(text)) kind = 'quota';
  else if (status === 429 || /quota|rate.?limit|resource_exhausted|too many requests/i.test(text)) kind = 'quota';
  else if (status === 401 || status === 403 || /api key|unauthori[sz]ed|forbidden|permission denied|invalid.{0,20}credential/i.test(text)) kind = 'auth';
  else if (status === 404 || /not found|no longer available|decommission|does not exist/i.test(text)) kind = 'model';
  else if ((status !== null && status >= 500) || /overload|unavailable|capacity/i.test(text)) kind = 'overloaded';
  else if (/fetch failed|econn|enotfound|etimedout|timed out|network/i.test(text)) kind = 'network';
  const retryAfterMs = parseRetryAfterMs(text);
  let window: ModelErrorInfo['window'] = null;
  if (kind === 'quota') window = /per.?day|daily|PerDay/i.test(text) && !/per.?minute/i.test(text) ? 'day' : retryAfterMs > 10 * 60_000 ? 'day' : 'minute';
  return { kind, message: redactSecrets(text).slice(0, 600), retryAfterMs, window };
}

function formatDuration(ms: number): string {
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