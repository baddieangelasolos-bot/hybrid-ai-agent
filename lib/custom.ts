import type { IconName } from '@/components/Icons';
import { AGENTS, AGENT_ORDER, BASE, type AgentDef, type AgentId, type Effort, type ToolGroup } from './agents';
import { MODEL_BY_KEY } from './models';
import { SKILLS } from './skills';

/* ---------------------------------- keys ---------------------------------- */

export type CustomKey = `custom:${string}`;
export type AgentKey = AgentId | CustomKey;

export const isBuiltinAgent = (k: unknown): k is AgentId => typeof k === 'string' && Object.prototype.hasOwnProperty.call(AGENTS, k);
export const isCustomKey = (k: unknown): k is CustomKey => typeof k === 'string' && /^custom:[a-z0-9][a-z0-9-]{0,31}$/.test(k);

/* ------------------------------ slash commands ------------------------------ */

export type BuiltinKey = 'memory' | 'clear' | 'incognito' | 'env' | 'primary' | 'profile' | 'last-chat';

export interface SlashCommand {
  id: string;
  /** Without the slash: a-z, 0-9 and dashes, 1 to 24 characters. */
  name: string;
  description: string;
  kind: 'builtin' | 'prompt';
  builtinKey?: BuiltinKey;
  /** May contain {{input}}, replaced by what is typed after the command. */
  prompt?: string;
  agent?: AgentKey;
  enabled: boolean;
}

/** The name each built-in action answers to inside the app. A renamed built-in is mapped back to this. */
export const BUILTIN_CANON: Record<BuiltinKey, string> = { memory: 'memory', clear: 'clear', incognito: 'incognito', env: 'env', primary: 'primary', profile: 'profile', 'last-chat': 'last' };
export const RESERVED_NAMES = new Set<string>(Object.values(BUILTIN_CANON));
export const NAME_RE = /^[a-z0-9-]{1,24}$/;

const BUILTINS: { key: BuiltinKey; name: string; description: string }[] = [
  { key: 'env', name: 'env', description: 'Save an environment variable straight to Vercel (never sent to any AI model). Use: /env NAME=value' },
  { key: 'memory', name: 'memory', description: 'Show saved memory facts' },
  { key: 'last-chat', name: 'last', description: 'Switch to your previous chat' },
  { key: 'primary', name: 'primary', description: 'Make a model #1 in an agent\'s fallback order. Use: /primary <model> [agent]' },
  { key: 'profile', name: 'profile', description: 'Open your profile and learned preferences' },
  { key: 'incognito', name: 'incognito', description: 'Start a private chat that is not saved' },
  { key: 'clear', name: 'clear', description: 'Start a new chat' },
];

export function defaultCommands(): SlashCommand[] {
  const builtins: SlashCommand[] = BUILTINS.map((b) => ({ id: 'b-' + b.key, name: b.name, description: b.description, kind: 'builtin', builtinKey: b.key, enabled: true }));
  const skills: SlashCommand[] = SKILLS.map((s) => ({ id: 's-' + s.id, name: s.command.slice(1), description: s.hint, kind: 'prompt', prompt: s.prompt + '\n\n{{input}}', agent: s.agent, enabled: true }));
  return [...skills, ...builtins];
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Cleans anything loaded from storage. A non-array means "never set" and gives the defaults; an empty array stays empty. */
export function normalizeCommands(raw: unknown): SlashCommand[] {
  if (!Array.isArray(raw)) return defaultCommands();
  const out: SlashCommand[] = [];
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object') continue;
    const kind = r.kind === 'builtin' ? 'builtin' : r.kind === 'prompt' ? 'prompt' : null;
    if (!kind) continue;
    const name = str(r.name, 24).toLowerCase();
    if (!NAME_RE.test(name) || names.has(name)) continue;
    let id = str(r.id, 40) || 'c-' + name;
    while (ids.has(id)) id += 'x';
    const c: SlashCommand = { id, name, description: str(r.description, 120), kind, enabled: r.enabled !== false };
    if (kind === 'builtin') {
      if (typeof r.builtinKey !== 'string' || !Object.prototype.hasOwnProperty.call(BUILTIN_CANON, r.builtinKey)) continue;
      c.builtinKey = r.builtinKey as BuiltinKey;
    } else {
      const p = str(r.prompt, 4000).trim();
      if (!p || RESERVED_NAMES.has(name)) continue;
      c.prompt = p;
      if (isBuiltinAgent(r.agent) || isCustomKey(r.agent)) c.agent = r.agent as AgentKey;
    }
    names.add(name);
    ids.add(id);
    out.push(c);
  }
  return out;
}

export interface CommandDraft {
  id: string;
  name: string;
  description: string;
  kind: 'builtin' | 'prompt';
  prompt?: string;
  agent?: string;
}

/** Returns a plain-English problem, or null when the draft can be saved. */
export function validateCommand(d: CommandDraft, all: SlashCommand[]): string | null {
  const name = d.name.trim().toLowerCase();
  if (!NAME_RE.test(name)) return 'Use 1 to 24 letters (a-z), numbers or dashes. No spaces and no slash.';
  if (all.some((c) => c.id !== d.id && c.name === name)) return '/' + name + ' already exists. Pick another name.';
  if (d.kind === 'prompt' && RESERVED_NAMES.has(name)) return '/' + name + ' belongs to a built-in command. Pick another name.';
  if (d.description.length > 120) return 'The description is too long (120 characters at most).';
  if (d.kind === 'prompt') {
    const p = (d.prompt ?? '').trim();
    if (!p) return 'Write what this command should do.';
    if (p.length > 4000) return 'The prompt is too long (4000 characters at most).';
  }
  if (d.agent && !isBuiltinAgent(d.agent) && !isCustomKey(d.agent)) return 'That agent does not exist.';
  return null;
}

/* ------------------------------- custom agents ------------------------------- */

export type CustomTool = 'web' | 'study' | 'workspace' | 'image' | 'utility' | 'files' | 'board' | 'mcp';
/** Custom agents can only ever get these groups. 'repo' and 'selfrepo' (GitHub, Vercel, the app's own code) are never allowed. */
export const CUSTOM_TOOLS: CustomTool[] = ['web', 'study', 'workspace', 'image', 'utility', 'files', 'board', 'mcp'];
export const CUSTOM_ICONS: IconName[] = ['spark', 'bot', 'code', 'search', 'brain', 'pen', 'eye', 'book', 'image', 'bolt', 'globe', 'chat'];
export const CUSTOM_HUES = ['#7c8cff', '#34d3a0', '#38bdf8', '#f59e0b', '#f472b6', '#a78bfa', '#fb923c', '#e879f9', '#facc15', '#ef4444'];
const EFFORTS: Effort[] = ['minimal', 'low', 'medium', 'high'];

export interface CustomAgent {
  id: CustomKey;
  name: string;
  tagline: string;
  prompt: string;
  hue: string;
  icon: IconName;
  /** Model keys in fallback order (1 to 10). */
  chain: string[];
  effort: Effort;
  tools: CustomTool[];
  maxSteps: number;
  leadMayUse: boolean;
}

export type CustomResult = { ok: true; agent: CustomAgent } | { ok: false; error: string };
const fail = (error: string): CustomResult => ({ ok: false, error });

export function validateCustomAgent(raw: unknown): CustomResult {
  if (!raw || typeof raw !== 'object') return fail('The agent definition is missing.');
  const r = raw as Record<string, unknown>;
  if (!isCustomKey(r.id)) return fail('The agent id must look like custom:my-agent.');
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (name.length < 1 || name.length > 40) return fail('The name must be 1 to 40 characters.');
  const tagline = typeof r.tagline === 'string' ? r.tagline.trim() : '';
  if (tagline.length > 140) return fail('The one-line description is too long (140 characters at most).');
  const prompt = typeof r.prompt === 'string' ? r.prompt.trim() : '';
  if (prompt.length < 1) return fail('Write instructions for the agent.');
  if (prompt.length > 4000) return fail('The instructions are too long (4000 characters at most).');
  if (typeof r.hue !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(r.hue)) return fail('The colour must look like #34d3a0.');
  if (typeof r.icon !== 'string' || !CUSTOM_ICONS.includes(r.icon as IconName)) return fail('That icon is not allowed.');
  if (!Array.isArray(r.chain) || r.chain.length < 1) return fail('Add at least one model.');
  const chain: string[] = [];
  for (const k of r.chain) {
    if (typeof k !== 'string' || !MODEL_BY_KEY[k]) return fail('Unknown model: ' + String(k).slice(0, 60));
    if (!chain.includes(k)) chain.push(k);
  }
  if (chain.length > 10) return fail('Use at most 10 models.');
  if (typeof r.effort !== 'string' || !EFFORTS.includes(r.effort as Effort)) return fail('The thinking level must be minimal, low, medium or high.');
  const toolsIn = r.tools === undefined ? [] : r.tools;
  if (!Array.isArray(toolsIn)) return fail('Tools must be a list.');
  const tools: CustomTool[] = [];
  for (const t of toolsIn) {
    if (typeof t !== 'string' || !CUSTOM_TOOLS.includes(t as CustomTool)) return fail('The tool group "' + String(t).slice(0, 30) + '" is not allowed for custom agents.');
    if (!tools.includes(t as CustomTool)) tools.push(t as CustomTool);
  }
  const maxSteps = r.maxSteps === undefined ? 1 : r.maxSteps;
  if (typeof maxSteps !== 'number' || !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 4) return fail('Max steps must be a whole number from 1 to 4.');
  return { ok: true, agent: { id: r.id, name, tagline, prompt, hue: r.hue, icon: r.icon as IconName, chain, effort: r.effort as Effort, tools, maxSteps, leadMayUse: r.leadMayUse === true } };
}

export function normalizeCustomAgents(raw: unknown): CustomAgent[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomAgent[] = [];
  for (const r of raw) {
    const v = validateCustomAgent(r);
    if (v.ok && !out.some((a) => a.id === v.agent.id)) out.push(v.agent);
    if (out.length >= 20) break;
  }
  return out;
}

/** Runtime definition used by the server. Uses the neutral id "quick" so no built-in per-agent rule applies to it. */
export function customToDef(a: CustomAgent): AgentDef {
  const tools = a.tools.filter((t) => CUSTOM_TOOLS.includes(t)) as ToolGroup[];
  return {
    id: 'quick',
    name: a.name,
    tagline: a.tagline,
    hue: a.hue,
    icon: a.icon,
    chain: a.chain,
    effort: a.effort,
    ttftMs: tools.length > 0 ? 45000 : 30000,
    maxSteps: a.maxSteps,
    tools,
    prompt: BASE + ' You are a custom agent made by the user, called "' + a.name + '". Follow these instructions from the user:\n' + a.prompt,
  };
}

/** Short, safe list of custom agents the Lead may mention. */
export function leadList(raw: unknown): { name: string; tagline: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { name: string; tagline: string }[] = [];
  for (const r of raw.slice(0, 5) as Record<string, unknown>[]) {
    const name = r && typeof r.name === 'string' ? r.name.trim().slice(0, 40) : '';
    if (name) out.push({ name, tagline: typeof r.tagline === 'string' ? r.tagline.trim().slice(0, 140) : '' });
  }
  return out;
}

/* ------------------------------ display helpers ------------------------------ */

export interface AgentView {
  key: string;
  name: string;
  tagline: string;
  hue: string;
  icon: IconName;
  custom: boolean;
  known: boolean;
}

export function resolveAgent(key: string | null | undefined, customs: CustomAgent[], fallbackName?: string): AgentView {
  if (key && isBuiltinAgent(key)) {
    const a = AGENTS[key];
    return { key, name: a.name, tagline: a.tagline, hue: a.hue, icon: a.icon, custom: false, known: true };
  }
  const c = key ? customs.find((x) => x.id === key) : undefined;
  if (c) return { key: c.id, name: c.name, tagline: c.tagline, hue: c.hue, icon: c.icon, custom: true, known: true };
  if (!key) return resolveAgent('auto', customs);
  return { key, name: fallbackName || 'Removed agent', tagline: 'This custom agent was deleted.', hue: '#8a93a6', icon: 'spark', custom: true, known: false };
}

export const knownAgent = (key: string | null | undefined, customs: CustomAgent[]): AgentView | null => {
  if (!key) return null;
  const v = resolveAgent(key, customs);
  return v.known ? v : null;
};

export function allAgentViews(customs: CustomAgent[]): AgentView[] {
  return [...AGENT_ORDER.map((id) => resolveAgent(id, customs)), ...customs.map((c) => resolveAgent(c.id, customs))];
}

export function slugify(name: string, taken: string[]): CustomKey {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'agent';
  let slug = base;
  let n = 2;
  while (taken.includes('custom:' + slug)) slug = base.slice(0, 24 - String(n).length - 1) + '-' + n++;
  return ('custom:' + slug) as CustomKey;
}
