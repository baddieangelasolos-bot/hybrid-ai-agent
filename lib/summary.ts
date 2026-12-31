// Automatic chat summaries (T39). Off unless switched on in Settings: each one costs a little model quota.
export interface SummaryMsg { role: string; parts?: unknown }

const textOf = (m: SummaryMsg) => (Array.isArray(m.parts) ? (m.parts as { type?: string; text?: string }[]).filter((p) => p.type === 'text').map((p) => p.text ?? '').join(' ').trim() : '');

/** The text to summarise, or null when the chat is too short to be worth a request. Only typed and answered text, no tool data. */
export function transcript(messages: SummaryMsg[], max = 6000): string | null {
  const lines = messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, text: textOf(m).slice(0, 800) })).filter((m) => m.text);
  if (lines.filter((m) => m.role === 'user').length < 2) return null;
  return lines.map((m) => (m.role === 'user' ? 'Owner: ' : 'EDITH: ') + m.text).join('\n').slice(-max);
}
