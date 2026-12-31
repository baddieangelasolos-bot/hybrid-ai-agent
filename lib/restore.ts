// T25: restore a file made by "Export". Nothing on this device is ever overwritten: a chat that differs is added as a copy.
import type { UIMessage } from 'ai';
import type { ThreadMeta } from './threads';

export interface BackupThread { meta: ThreadMeta; messages: UIMessage[] }
export interface Backup { threads: BackupThread[]; facts: string[] }

// Raise this when the file layout changes. Files without a number are version 1.
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_CHARS = 20_000_000;
const isText = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function okMessage(m: unknown): m is UIMessage {
  const x = m as { id?: unknown; role?: unknown; parts?: unknown };
  return !!x && isText(x.id) && (x.role === 'user' || x.role === 'assistant') && Array.isArray(x.parts) && x.parts.every((p) => !!p && typeof (p as { type?: unknown }).type === 'string');
}

export function parseBackup(raw: string): Backup | null {
  if (raw.length > MAX_BACKUP_CHARS) return null;
  let d: { app?: unknown; version?: unknown; threads?: unknown; memory?: unknown };
  try { d = JSON.parse(raw); } catch { return null; }
  if (!d || d.app !== 'Hybrid AI Agent' || !Array.isArray(d.threads)) return null;
  if (d.version !== undefined && !(Number(d.version) <= BACKUP_VERSION)) return null; // made by a newer EDITH
  const threads: BackupThread[] = [];
  for (const t of d.threads as BackupThread[]) {
    // ids become storage keys, so only plain ones are accepted
    if (!t?.meta || !/^[A-Za-z0-9_-]{1,80}$/.test(String(t.meta.id)) || !Array.isArray(t.messages)) continue;
    const messages = t.messages.filter(okMessage);
    if (messages.length === 0) continue;
    const at = Number(t.meta.updatedAt) || 0;
    threads.push({ meta: { ...t.meta, title: isText(t.meta.title) ? t.meta.title : 'Restored chat', updatedAt: at }, messages });
  }
  const facts = Array.isArray(d.memory) ? d.memory.map((f) => (f as { fact?: unknown })?.fact).filter((f): f is string => isText(f, 300)) : [];
  return { threads, facts };
}

/** Which chats to write. `load` reads the saved messages of a chat that already exists. */
export async function planRestore(backup: Backup, existing: ThreadMeta[], load: (id: string) => Promise<UIMessage[]>): Promise<BackupThread[]> {
  const ids = new Set(existing.map((t) => t.id));
  const out: BackupThread[] = [];
  for (const t of backup.threads) {
    if (!ids.has(t.meta.id)) { out.push(t); ids.add(t.meta.id); continue; }
    if (JSON.stringify(await load(t.meta.id)) === JSON.stringify(t.messages)) continue;
    const id = (t.meta.id + '-restored').slice(0, 80);
    if (ids.has(id)) continue; // already restored once
    ids.add(id);
    out.push({ meta: { ...t.meta, id, title: t.meta.title + ' (from backup)' }, messages: t.messages });
  }
  return out;
}
