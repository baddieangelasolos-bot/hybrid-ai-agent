'use client';
// Saves a summary as a "Chat summary" memory fact when the owner leaves a chat.
import { addFact, deleteFact, looksLikeSecret } from './memory';
import { loadSettingsLocal } from './settings';
import { transcript, type SummaryMsg } from './summary';

const done = new Set<string>();

export async function saveChatSummary(chatId: string, messages: SummaryMsg[]) {
  const s = loadSettingsLocal();
  if (!s.chatSummaries || !s.memoryEnabled || chatId.startsWith('incognito-')) return;
  const text = transcript(messages);
  const mark = chatId + ':' + (text?.length ?? 0);
  if (!text || done.has(mark)) return;
  done.add(mark);
  try {
    const j = await fetch('/api/summarize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, off: s.disabledProviders }) }).then((r) => r.json());
    if (!j?.ok || looksLikeSecret(j.summary)) return;
    await deleteFact('summary-' + chatId);
    await addFact({ id: 'summary-' + chatId, fact: j.summary, tag: 'summary' });
  } catch {
    done.delete(mark); // try again next time this chat is left
  }
}
