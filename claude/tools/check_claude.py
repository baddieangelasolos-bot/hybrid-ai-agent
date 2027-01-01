#!/usr/bin/env python3
"""Self-check of the claude folder. Run from the repo root: python3 claude/tools/check_claude.py
Required files exist, the handover is dated, no secrets are tracked, and file paths named in the core docs exist."""
import os, re, subprocess, sys

os.chdir(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip())
NAMES = ['ARCHITECTURE', 'RULES', 'HANDOVER', 'AUTONOMOUS', 'HOW_CLAUDE_WORKS', 'TODO', 'IDEAS', 'CHANGELOG', 'SECRETS_MAP', 'START_PROMPT', 'UPDATE_PROTOCOL', 'REBUILD_PROMPT']
DOCS = ['CLAUDE.md'] + ['claude/%s.md' % n for n in NAMES]
problems = ['missing or empty: ' + f for f in DOCS + ['claude/tools/check_claude.py', 'claude/tools/screenshot.py', 'claude/tools/refresh.py'] if not os.path.isfile(f) or os.path.getsize(f) < 100]
if not problems and 'Last updated: 20' not in open('claude/HANDOVER.md').read():
    problems.append('HANDOVER.md has no "Last updated" date')

# real-looking values only; short examples such as "ghp_..." are fine
SECRET = re.compile(r'github_pat_[A-Za-z0-9_]{60,}|\bgh[pos]_[A-Za-z0-9]{36}\b|\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}|AIza[0-9A-Za-z_-]{35}|\bgsk_[A-Za-z0-9]{40,}')
for f in subprocess.check_output(['git', 'ls-files', '-co', '--exclude-standard'], text=True).split('\n'):
    if f and os.path.isfile(f) and os.path.getsize(f) < 1_000_000 and not f.startswith('tests/'):
        if SECRET.search(open(f, encoding='utf-8', errors='ignore').read()):
            problems.append('looks like a secret in ' + f)

# TODO, ARCHITECTURE and the plans may name files that are only planned
PATH = re.compile(r'`((?:app|lib|components|runner|claude|e2e|tests|skills|workers)/[A-Za-z0-9_./\[\]-]*)`')
for doc in [d for d in DOCS if d not in ('claude/TODO.md', 'claude/ARCHITECTURE.md', 'claude/REBUILD_PROMPT.md') and os.path.isfile(d)]:
    for p in PATH.findall(open(doc).read()):
        if p != 'claude/NEXT_TASK.md' and not os.path.exists(p):  # optional hand-over file
            problems.append('%s names a missing path: %s' % (doc, p))

if re.search(r'(?m)^\s*- \[x\]', open('claude/TODO.md').read()):
    problems.append('claude/TODO.md holds finished items: remove them and record them in ARCHITECTURE.md')
m = subprocess.run([sys.executable, 'claude/tools/map.py', '--check'], capture_output=True, text=True)
if m.returncode:
    problems.append(m.stdout.strip() or 'map check failed')

print('\n'.join(problems) if problems else 'OK')
sys.exit(1 if problems else 0)
