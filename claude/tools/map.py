#!/usr/bin/env python3
"""Writes the file list in claude/ARCHITECTURE.md: one line per code file (path, lines, what it does).
Run after adding, moving or deleting a file:  python3 claude/tools/map.py
`--check` only reports files that are missing from the file list (used by check_claude.py)."""
import os, re, subprocess, sys

os.chdir(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip())
P = 'claude/ARCHITECTURE.md'
START, END = '<!-- FILES:START -->', '<!-- FILES:END -->'
files = sorted(f for f in subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], text=True).split('\n')
               if re.search(r'\.(ts|tsx|mjs|js|py|sh|css)$', f) and not f.startswith(('tests/', 'runner/test/', 'claude/plans/')) and os.path.exists(f))

def purpose(f):
    s = open(f, encoding='utf-8', errors='ignore').read()
    for l in s.split('\n')[:14]:
        m = re.match(r'\s*(?://+|/\*+|#(?!!)|""")\s*(.{12,})', l)
        if m and not m.group(1).startswith(('eslint', '@ts', '-*-')):
            return m.group(1).replace('*/', '').replace('"""', '').strip()[:90]
    names = re.findall(r'^export (?:default )?(?:async )?(?:function|const|class|interface|type) (\w+)', s, re.M)
    names += [m + ' handler' for m in re.findall(r'^export (?:async )?function (GET|POST|PUT|DELETE)\b', s, re.M) if m not in names]
    return ('has ' + ', '.join(names[:5])) if names else ''

if '--check' in sys.argv:
    text = open(P, encoding='utf-8').read()
    missing = [f for f in files if '`%s`' % f not in text]
    if missing:
        print('missing from claude/ARCHITECTURE.md (run python3 claude/tools/map.py): ' + ', '.join(missing[:8]))
        sys.exit(1)
    sys.exit(0)

out, folder = [START], None
for f in files:
    d = os.path.dirname(f) or '(root)'
    if d != folder:
        folder = d
        out.append('\n**%s**' % d)
    n = sum(1 for _ in open(f, encoding='utf-8', errors='ignore'))
    out.append('- `%s` %d: %s' % (f, n, purpose(f)))
out.append(END)
s = open(P, encoding='utf-8').read()
s = re.sub(re.escape(START) + '.*?' + re.escape(END), lambda m: '\n'.join(out), s, flags=re.S)
open(P, 'w', encoding='utf-8').write(s)
print('map: %d files' % len(files))
