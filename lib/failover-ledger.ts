// The in-memory cooldown and rate ledger for model failover (split out of failover.ts, T05).
import { MODEL_BY_KEY, localModelDef, type ModelDef } from './models';
import type { ErrorKind, ModelErrorInfo } from './failover-errors';

/* ---------------------------------- ledger ---------------------------------- */

export interface RateInfo {
  remReq?: number;
  limReq?: number;
  remTok?: number;
  limTok?: number;
  at: number;
}

export interface LedgerEntry {
  key: string;
  until: number;
  kind: ErrorKind | null;
  window: 'minute' | 'day' | null;
  message: string;
  lastOkAt?: number;
  lastFailAt?: number;
  rate?: RateInfo;
}

const ledger = new Map<string, LedgerEntry>();

function entry(key: string): LedgerEntry {
  let e = ledger.get(key);
  if (!e) {
    e = { key, until: 0, kind: null, window: null, message: '' };
    ledger.set(key, e);
  }
  return e;
}

/** Gemini free-tier daily quotas reset at midnight Pacific time. */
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
    case 'billing':
      return 6 * 3600_000; // needs the owner to add credit; do not keep trying a model that cannot answer for free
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
  const def = MODEL_BY_KEY[key] ?? (key.startsWith('local:') ? localModelDef(key.slice(6)) : undefined);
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

/** Cooldowns the browser remembered from earlier visits: lets a cold serverless instance skip exhausted models. */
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

