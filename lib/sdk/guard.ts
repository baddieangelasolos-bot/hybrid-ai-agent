// Guardrails, handoff limits and permission hooks (T40): the patterns of the OpenAI Agents SDK (guardrails, handoffs)
// and the Claude Agent SDK (permission hooks, plan/build modes), as small functions with no extra package.
import { redactSecrets } from '../security';

export type Verdict = { ok: true } | { ok: false; reason: string };
export type Guardrail = (text: string) => Verdict | Promise<Verdict>;

export const maxLength = (n: number): Guardrail => (t) => (t.length <= n ? { ok: true } : { ok: false, reason: 'Too long (' + t.length + ' characters, the limit is ' + n + ').' });
export const noSecrets = (): Guardrail => (t) => (redactSecrets(t) === t ? { ok: true } : { ok: false, reason: 'The text looks like it contains a secret.' });
export const blockPattern = (re: RegExp, reason: string): Guardrail => (t) => (re.test(t) ? { ok: false, reason } : { ok: true });

/** Runs the guardrails in order; the first one that says no wins. A guardrail that throws counts as a no (fail closed). */
export async function runGuardrails(text: string, guards: Guardrail[]): Promise<Verdict> {
  for (const g of guards) {
    try {
      const v = await g(text);
      if (!v.ok) return v;
    } catch {
      return { ok: false, reason: 'A safety check failed to run.' };
    }
  }
  return { ok: true };
}

// ---- handoffs -----------------------------------------------------------------------------------------------

export interface HandoffPolicy {
  /** Agents the caller may hand work to. */
  allowed: string[];
  /** Hand-offs inside one request. */
  maxPerTurn: number;
  /** A specialist that was handed work may not hand it on again when this is 1. */
  maxDepth: number;
}
export interface HandoffState {
  count: number;
  depth: number;
}
export function checkHandoff(policy: HandoffPolicy, state: HandoffState, to: string): Verdict {
  if (!policy.allowed.includes(to)) return { ok: false, reason: 'Not allowed to hand work to "' + to + '".' };
  if (state.depth >= policy.maxDepth) return { ok: false, reason: 'A specialist may not hand work on again.' };
  if (state.count >= policy.maxPerTurn) return { ok: false, reason: 'Hand-off limit reached for this request (' + policy.maxPerTurn + ').' };
  return { ok: true };
}

// ---- permission hooks ---------------------------------------------------------------------------------------

export type Decision = 'allow' | 'ask' | 'deny';
export type Mode = 'plan' | 'build';
export interface ToolCall {
  tool: string;
  input: unknown;
  mode: Mode;
}
/** Return a decision, or undefined to have no opinion. */
export type PermissionHook = (call: ToolCall) => Decision | undefined;

const RANK: Record<Decision, number> = { allow: 0, ask: 1, deny: 2 };

/** The strictest opinion wins (deny > ask > allow). With no opinions the answer is `fallback` (default ask). */
export function decide(hooks: PermissionHook[], call: ToolCall, fallback: Decision = 'ask'): Decision {
  let best: Decision | undefined;
  for (const h of hooks) {
    const d = h(call);
    if (d && (best === undefined || RANK[d] > RANK[best])) best = d;
  }
  return best ?? fallback;
}

/** Plan mode may read but never change anything: every tool in `writers` is denied. */
export const planModeHook = (writers: string[]): PermissionHook => (c) => (c.mode === 'plan' && writers.includes(c.tool) ? 'deny' : undefined);
export const denyToolsHook = (tools: string[]): PermissionHook => (c) => (tools.includes(c.tool) ? 'deny' : undefined);
export const allowToolsHook = (tools: string[]): PermissionHook => (c) => (tools.includes(c.tool) ? 'allow' : undefined);
/** Deny a tool whose JSON input matches the pattern (for example paths with "..", or ".env"). */
export const denyInputHook = (tool: string, re: RegExp): PermissionHook => (c) => {
  if (c.tool !== tool) return undefined;
  let s = '';
  try {
    s = JSON.stringify(c.input) ?? '';
  } catch {
    return 'deny';
  }
  return re.test(s) ? 'deny' : undefined;
};
