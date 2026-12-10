import type { LanguageModel } from 'ai';
import type { ModelDef, Provider } from '../models';
import type { Effort } from '../agents';

export type ErrorKind = 'quota' | 'auth' | 'model' | 'overloaded' | 'network' | 'timeout' | 'other';

export interface ModelErrorInfo {
  kind: ErrorKind;
  message: string;
  retryAfterMs: number;
  window: 'minute' | 'day' | null;
}

export interface ModelNode {
  def: ModelDef;
  key: string;
  label: string;
  create: () => LanguageModel;
}

export interface ChainRequest {
  agent: string;
  vision?: boolean;
  docs?: boolean;
  tools?: boolean;
  estTokens?: number;
  rotation?: number;
  order?: string[];
}

export interface Chain {
  nodes: ModelNode[];
  skipped: { key: string; why: string }[];
}

export interface FailoverOptions {
  effort: Effort;
  ttftMs: number;
  idleMs?: number;
  onModel?: (node: ModelNode) => void;
}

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

export interface ProviderHealth {
  id: Provider;
  label: string;
  configured: boolean;
  healthy: boolean;
  reason: string;
  freeModelCount: number;
  nextFailover?: number;
  rateLimitRemaining?: number;
  rateLimitLimit?: number;
}

export type StreamPart = Record<string, unknown>;

export type AnyModel = {
  doStream: (options: Record<string, unknown>) => Promise<{ stream: ReadableStream<StreamPart>; response?: { headers?: Record<string, string> } } & Record<string, unknown>>;
  doGenerate: (options: Record<string, unknown>) => Promise<Record<string, unknown> & { response?: { headers?: Record<string, string> } }>;
} & Record<string, unknown>;