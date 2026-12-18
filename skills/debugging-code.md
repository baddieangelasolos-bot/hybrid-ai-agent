---
name: debugging-code
description: Find and fix a bug step by step: reproduce, read the exact error, isolate, fix, verify, retry with a limit
tags: debug, bug, error, fix, crash, exception, stack trace, failing, not working, code
---
1. Reproduce first. Get the exact command and the exact error text. Do not guess from the description alone.
2. Read the error from the bottom up. Find the first line that is YOUR code, not a library.
3. Form ONE hypothesis and test it with the smallest check (print, assert, tiny script). Change one thing at a time.
4. Fix the cause, not the symptom. If a test or run still fails, read the new error, do not repeat the same fix.
5. Retry at most 3 times with a different idea each time. If still stuck, say what you tried and what you learned.
6. Verify: run the original failing case again and one nearby case. Only then say it works, and say exactly what you ran.
