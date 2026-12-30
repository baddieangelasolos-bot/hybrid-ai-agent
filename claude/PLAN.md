# PLAN: Coding Sessions control panel (2026-12-30)

**Problem:** a session was only a card. You could not see or try the result, or steer the work, without hunting through the chat.

**Design:** list (totals, progress) → tap "Open panel" → one screen:
1. Header: goal, stage bar, files and commits.
2. Tabs: **Result** (files + Preview), **Steps** (what the agent did).
3. Controls: Continue, Review, "Change something" box, Open chat, Report, Back.

Everything is read from the session's chat; controls send a message into that chat (Coder agent). No new storage.

**Later, not built:** live progress while the reply streams, stop button in the panel, rename/duplicate, per-session model choice.
