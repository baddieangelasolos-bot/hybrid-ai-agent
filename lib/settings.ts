import type { Effort } from './agents';
import { defaultCommands, isBuiltinAgent, normalizeCommands, normalizeCustomAgents, type AgentKey, type CustomAgent, type SlashCommand } from './custom';
import { PROVIDER_LABEL } from './models';
import { DEFAULT_LOCAL_BRAIN, normalizeLocalBrain, type LocalBrain } from './localbrain';
import { DEFAULT_CONTROLS, normalizeControls, type ConnectorControls } from './connectors/modes';
import type { Persona } from './types';

export type ThemePref = 'system' | 'dark' | 'light';
export type AccentPref = 'signal' | 'cobalt' | 'violet' | 'teal' | 'rose' | 'red' | 'indigo' | 'amber'; // indigo and amber are old saved values, mapped to signal on load

export interface Settings {
  theme: ThemePref;
  accent: AccentPref;
  fontScale: 'sm' | 'md' | 'lg';
  reduceMotion: boolean;
  agent: AgentKey;
  persona: Persona;
  memoryEnabled: boolean;
  incognitoDefault: boolean;
  chatSummaries: boolean;
  showRoute: boolean;
  showTrace: boolean;
  sendOnEnter: boolean;
  haptics: boolean;
  voiceEngine: 'browser' | 'whisper';
  voiceLang: string;
  autoSpeak: boolean;
  /** Saved fallback order per agent (model keys); empty = built-in order. */
  chains: Record<string, string[]>;
  /** Saved thinking level per agent; empty = built-in default. */
  efforts: Record<string, Effort>;
  /** Slash commands the user can see, edit, add and delete. */
  commands: SlashCommand[];
  /** Agents the user created (instructions + models + tools). */
  customAgents: CustomAgent[];
  /** Model providers the user switched OFF (provider ids such as 'groq'). EDITH never uses their models. */
  disabledProviders: string[];
  /** Connectors Mode: Built-In and Zapier switches plus connections switched off one by one. */
  connectors: ConnectorControls;
  /** Local Brain: your own computer first, cloud as automatic backup. */
  localBrain: LocalBrain;
  /** Use your Knowledge documents in chats (only matters when you added documents). */
  knowledgeEnabled: boolean;
  /** Glass look: translucent layers, light edges, ambient glow. Off = plain solid surfaces (also faster on old phones). */
  glass: boolean;
  /** Stronger text and borders for easier reading. */
  highContrast: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  accent: 'signal',
  fontScale: 'md',
  reduceMotion: false,
  agent: 'auto',
  persona: 'default',
  memoryEnabled: true,
  incognitoDefault: false,
  chatSummaries: false,
  showRoute: true,
  showTrace: true,
  sendOnEnter: false,
  haptics: true,
  voiceEngine: 'browser',
  voiceLang: 'en-US',
  autoSpeak: false,
  chains: {},
  efforts: {},
  commands: defaultCommands(),
  customAgents: [],
  disabledProviders: [],
  connectors: DEFAULT_CONTROLS,
  localBrain: DEFAULT_LOCAL_BRAIN,
  knowledgeEnabled: true,
  glass: true,
  highContrast: false,
};

export const SETTINGS_KEY = 'hya:settings';
export const SETTINGS_STORE_KEY = 'prefs/settings';

/** Cleans settings loaded from this device or Drive so a bad value can never break the app. */
export function sanitizeSettings(s: Settings): Settings {
  const customAgents = normalizeCustomAgents(s.customAgents);
  const commands = normalizeCommands(s.commands);
  const agent: AgentKey = isBuiltinAgent(s.agent) || customAgents.some((c) => c.id === s.agent) ? s.agent : 'auto';
  const accent: AccentPref = s.accent === 'indigo' || s.accent === 'amber' || !s.accent ? 'signal' : s.accent;
  const disabledProviders = Array.isArray(s.disabledProviders) ? [...new Set(s.disabledProviders.filter((p) => typeof p === 'string' && p in PROVIDER_LABEL))] : [];
  return { ...s, accent, commands, customAgents, agent, disabledProviders, connectors: normalizeControls(s.connectors), localBrain: normalizeLocalBrain(s.localBrain), knowledgeEnabled: s.knowledgeEnabled !== false, glass: s.glass !== false, highContrast: s.highContrast === true };
}

export function loadSettingsLocal(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? sanitizeSettings({ ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettingsLocal(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage can be blocked in private windows */
  }
}

export function resolveTheme(pref: ThemePref): 'dark' | 'light' {
  if (pref === 'system') return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return pref;
}

export function applyTheme(s: Settings): void {
  const d = document.documentElement;
  const theme = resolveTheme(s.theme);
  d.dataset.theme = theme;
  d.dataset.accent = s.accent;
  d.dataset.font = s.fontScale;
  if (s.reduceMotion) d.dataset.motion = 'off';
  else delete d.dataset.motion;
  if (s.glass === false) d.dataset.glass = 'off';
  else delete d.dataset.glass;
  if (s.highContrast) d.dataset.contrast = 'high';
  else delete d.dataset.contrast;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0a0c10' : '#f2f3f6');
}

export function haptic(enabled: boolean, ms = 8): void {
  if (enabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(ms);
}

/** Remembers which models ran out of quota so the server can skip them even on a cold start. */
const COOLDOWN_KEY = 'hya:cooldowns';

export function loadCooldowns(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(COOLDOWN_KEY) || '{}') as Record<string, number>;
    const now = Date.now();
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number' && v > now));
  } catch {
    return {};
  }
}

export function mergeServerLedger(ledger: { key: string; until: number }[]): Record<string, number> {
  const next = loadCooldowns();
  for (const e of ledger) {
    if (e.until > Date.now()) next[e.key] = e.until;
    else delete next[e.key];
  }
  try {
    localStorage.setItem(COOLDOWN_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
