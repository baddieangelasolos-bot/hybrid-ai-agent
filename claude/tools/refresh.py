#!/usr/bin/env python3
"""Regenerates the AUTO FACTS block of claude/ARCHITECTURE.md from the repo (names and counts only, never secret values).
Run from the repo root:  python3 claude/tools/refresh.py"""
import datetime, os, re, subprocess, sys

ROOT = subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip()
os.chdir(ROOT)
sh = lambda *a: subprocess.check_output(a, text=True).strip()
files = [f for f in sh('git', 'ls-files').split('\n') if f]
code = [f for f in files if re.search(r'\.(ts|tsx|py|mjs|css)$', f)]

def lines(f):
    try:
        return sum(1 for _ in open(f, encoding='utf-8', errors='ignore'))
    except OSError:
        return 0

tops = {}
for f in files:
    top = f.split('/')[0] if '/' in f else '(root)'
    tops[top] = tops.get(top, 0) + 1

env = set()
for f in code:
    if f.startswith(('lib/', 'app/', 'components/', 'middleware', 'next.config')) or f in ('next.config.ts', 'proxy.ts', 'middleware.ts'):
        for m in re.finditer(r'process\.env\.([A-Z][A-Z0-9_]{2,})', open(f, encoding='utf-8', errors='ignore').read()):
            env.add(m.group(1))
reg = open('lib/connectors/registry.ts', encoding='utf-8').read() if os.path.exists('lib/connectors/registry.ts') else ''
for m in re.finditer(r"env: '([A-Z][A-Z0-9_]+)'", reg):
    env.add(m.group(1))
for e in ('NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'VERCEL_URL', 'NEXT_RUNTIME', 'CI'):
    env.discard(e)

pages = re.findall(r"href: '(/[a-z-]*)', label: '([^']+)'", open('components/AppShell.tsx', encoding='utf-8').read()) if os.path.exists('components/AppShell.tsx') else []
api = sorted(re.sub(r'^app|/route\.ts$', '', f) for f in files if f.startswith('app/api/') and f.endswith('route.ts'))
unit = sorted(f for f in files if f.startswith('tests/') and f.endswith('.test.ts'))
e2e = sorted(f for f in files if f.startswith('e2e/') and f.endswith('.py'))
big = sorted(((lines(f), f) for f in code), reverse=True)[:8]

out = []
out.append('<!-- AUTO:START (written by claude/tools/refresh.py, do not edit by hand) -->')
out.append('Generated: %s UTC | branch `%s` | HEAD `%s` %s' % (datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M'), sh('git', 'rev-parse', '--abbrev-ref', 'HEAD'), sh('git', 'rev-parse', '--short', 'HEAD'), sh('git', 'log', '-1', '--format=%s')[:90]))
out.append('')
out.append('Tracked files: %d | code files: %d | code lines: %d' % (len(files), len(code), sum(lines(f) for f in code)))
out.append('')
out.append('Top-level folders (tracked files): ' + ', '.join('`%s` %d' % (k, v) for k, v in sorted(tops.items(), key=lambda x: -x[1])))
out.append('')
out.append('Sidebar pages: ' + (', '.join('%s (`%s`)' % (n, h) for h, n in pages) or 'see components/AppShell.tsx'))
out.append('')
out.append('API routes (%d): ' % len(api) + ', '.join('`%s`' % a for a in api))
out.append('')
out.append('Unit tests (`pnpm test`): ' + ', '.join('`%s`' % os.path.basename(t) for t in unit))
out.append('')
out.append('Browser tests (`e2e/`): ' + ', '.join('`%s`' % os.path.basename(t) for t in e2e))
out.append('')
out.append('Biggest code files (lines): ' + ', '.join('`%s` %d' % (f, n) for n, f in big))
out.append('')
out.append('Environment variable NAMES the code reads (values live in Vercel, never here): ' + ', '.join('`%s`' % e for e in sorted(env)))
out.append('<!-- AUTO:END -->')
block = '\n'.join(out)

p = 'claude/ARCHITECTURE.md'
s = open(p, encoding='utf-8').read()
if '<!-- AUTO:START' in s:
    s = re.sub(r'<!-- AUTO:START.*?<!-- AUTO:END -->', lambda m: block, s, flags=re.S)
else:
    s = s.rstrip('\n') + '\n\n## 8. Automatic facts (regenerate with `python3 claude/tools/refresh.py`)\n\n' + block + '\n'
open(p, 'w', encoding='utf-8').write(s)
print('updated', p, '(%d env names, %d API routes)' % (len(env), len(api)))
