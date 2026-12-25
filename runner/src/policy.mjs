// What a command may do (T26). Everything here is a HEURISTIC gate on the command text. It is not a sandbox: the child runs
// as the phone user, and PRoot / Termux give no real isolation. The hard blocks and approval classes reduce accidents and stop
// the worst mistakes; the real protections are the owner's per-action approval and a throw-away workspace.
import fs from 'node:fs';
import path from 'node:path';

export const CLASSES = ['read', 'build-test', 'filesystem-mutate', 'git-mutate', 'network', 'other'];
const PROTECTED_BRANCH = /^(main|master|trunk|develop|dev|production|prod|release[\w./-]*|stable)$/i;

/** Split a shell line into simple segments (&&, ||, ;, |, &, newline), respecting quotes. Marks lines with substitutions. */
export function splitSegments(line) {
  const segs = [];
  let cur = '';
  let q = null;
  let subst = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      cur += c;
      if (c === '\\' && q === '"' && i + 1 < line.length) cur += line[++i];
      else if (c === q) q = null;
      if (q === '"' && (c === '`' || (c === '$' && line[i + 1] === '('))) subst = true;
      continue;
    }
    if (c === '\\' && i + 1 < line.length) { cur += c + line[++i]; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === '`' || (c === '$' && line[i + 1] === '(') || ((c === '<' || c === '>') && line[i + 1] === '(')) subst = true;
    if (c === '\n' || c === ';' || c === '|' || c === '&') {
      if ((c === '|' || c === '&') && line[i + 1] === c) i++;
      if (cur.trim()) segs.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) segs.push(cur.trim());
  return { segs, subst, unterminatedQuote: q !== null };
}

export function tokens(seg) {
  const out = [];
  const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(seg))) out.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2] !== undefined ? m[2] : m[3]);
  return out;
}

function stripWrappers(t) {
  let i = 0;
  while (i < t.length) {
    if (/^[A-Za-z_]\w*=/.test(t[i])) { i++; continue; }
    if (['env', 'nohup', 'time', 'command', 'nice', 'stdbuf'].includes(path.basename(t[i]))) { i++; continue; }
    if (path.basename(t[i]) === 'timeout' && t[i + 1] && /^\d/.test(t[i + 1])) { i += 2; continue; }
    break;
  }
  return t.slice(i);
}

const READ = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'egrep', 'fgrep', 'rg', 'pwd', 'wc', 'sort', 'uniq', 'echo', 'printf', 'true', 'false', 'which', 'whoami', 'date', 'stat', 'file', 'tree', 'diff', 'cut', 'tr', 'basename', 'dirname', 'realpath', 'du', 'df', 'awk', 'less', 'more', 'printenv', 'env', 'test', '[', 'sleep']);
const BUILD = new Set(['node', 'deno', 'bun', 'python', 'python3', 'pytest', 'tsc', 'eslint', 'prettier', 'go', 'cargo', 'make', 'jest', 'vitest', 'mocha', 'java', 'javac', 'gcc', 'g++', 'rustc', 'ruby', 'php', 'dotnet', 'mvn', 'gradle', 'cmake', 'npx']);
const PKG = new Set(['npm', 'pnpm', 'yarn']);
const FS_MUTATE = new Set(['rm', 'mv', 'cp', 'mkdir', 'rmdir', 'touch', 'ln', 'chmod', 'chown', 'truncate', 'dd', 'install', 'patch', 'tee', 'unlink', 'shred']);
const NETWORK = new Set(['curl', 'wget', 'ssh', 'scp', 'rsync', 'nc', 'ncat', 'telnet', 'ftp', 'sftp', 'ping', 'gh', 'dig', 'nslookup']);
const GIT_READ = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files', 'blame', 'describe', 'shortlog', 'grep', 'cat-file', 'ls-tree', 'rev-list', 'reflog', 'help', 'version']);
const GIT_NET = new Set(['clone', 'fetch', 'pull', 'push', 'ls-remote', 'remote']);

function classifySegment(seg) {
  const t = stripWrappers(tokens(seg));
  const out = new Set();
  if (/(^|[^<>&0-9])>{1,2}[^&]/.test(seg.replace(/"[^"]*"|'[^']*'/g, '')) && !/>\s*\/dev\/null\b/.test(seg)) out.add('filesystem-mutate');
  if (!t.length) return out;
  const cmd = path.basename(t[0]);
  const rest = t.slice(1);
  const has = (...fl) => rest.some((a) => fl.includes(a));
  if (cmd === 'git') {
    const sub = rest.find((a) => !a.startsWith('-')) ?? '';
    if (GIT_READ.has(sub)) out.add('read');
    else if (sub === 'branch') out.add(has('-d', '-D', '-m', '-M', '--delete', '--move', '-c', '-C') ? 'git-mutate' : 'read');
    else if (sub === 'config') out.add(has('--get', '-l', '--list', '--get-all') ? 'read' : 'git-mutate');
    else out.add('git-mutate');
    if (GIT_NET.has(sub) && !(sub === 'remote' && !has('add', 'set-url', 'update') )) out.add('network');
    return out;
  }
  if (PKG.has(cmd)) {
    const sub = rest.find((a) => !a.startsWith('-')) ?? '';
    out.add('build-test');
    if (['install', 'i', 'add', 'ci', 'update', 'upgrade', 'up', 'publish', 'dlx', 'create', 'exec'].includes(sub)) out.add('network');
    return out;
  }
  if (cmd === 'pip' || cmd === 'pip3') { out.add(has('install', 'download') ? 'network' : 'read'); if (has('install', 'uninstall')) out.add('filesystem-mutate'); return out; }
  if (cmd === 'sed') { out.add(rest.some((a) => /^-[a-zA-Z]*i/.test(a) || a === '--in-place') ? 'filesystem-mutate' : 'read'); return out; }
  if (cmd === 'find') { out.add(has('-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint') ? 'filesystem-mutate' : 'read'); if (has('-exec', '-execdir', '-ok', '-okdir')) out.add('other'); return out; }
  if (READ.has(cmd)) { out.add('read'); return out; }
  if (BUILD.has(cmd)) { out.add('build-test'); return out; }
  if (FS_MUTATE.has(cmd)) { out.add('filesystem-mutate'); return out; }
  if (NETWORK.has(cmd)) { out.add('network'); return out; }
  out.add('other');
  return out;
}

/** The set of classes a whole command line touches. Substitutions, eval, sudo, sh -c and the like count as 'other'. */
export function classify(line) {
  const { segs, subst, unterminatedQuote } = splitSegments(line);
  const all = new Set();
  for (const s of segs) for (const c of classifySegment(s)) all.add(c);
  const lead = segs.flatMap((s) => stripWrappers(tokens(s)).slice(0, 1)).map((x) => path.basename(x));
  if (subst || unterminatedQuote || lead.some((c) => ['eval', 'source', '.', 'exec', 'sudo', 'su', 'sh', 'bash', 'zsh', 'dash', 'ash', 'xargs', 'nohup', 'setsid', 'screen', 'tmux', 'crontab', 'at'].includes(c))) all.add('other');
  if (/\b(sh|bash)\b\s*$/.test(line.replace(/\s+/g, ' ')) || /\|\s*(sh|bash|zsh)\b/.test(line)) all.add('other');
  if (all.size === 0) all.add('other');
  return all;
}

const BLOCKS = [
  [/\bgh\s+repo\s+delete\b/i, 'gh repo delete is never allowed.'],
  [/\bgh\s+(auth\s+(token|refresh)|secret\s+(list|set|delete)|api\s+.*\b(delete|DELETE)\b)/i, 'That gh command could expose or destroy credentials or repositories.'],
  [/\bgit\s+(-\w+\s+\S+\s+)*push\b[^;&|\n]*\s--mirror\b/i, 'git push --mirror is never allowed.'],
  [/\bgit\s+(-\w+\s+\S+\s+)*branch\s+(-\w*[dD]\w*|--delete)\b[^;&|\n]*\b(main|master|trunk|develop|production|prod)\b/i, 'Deleting a protected branch is never allowed.'],
  [/(^|[;&|\s])(mkfs(\.\w+)?|fdisk|parted|wipefs)\b/i, 'Disk formatting commands are never allowed.'],
  [/\bdd\b[^;&|\n]*\bof=\/dev\//i, 'Writing to a device is never allowed.'],
  [/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, 'A fork bomb is never allowed.'],
  [/(^|[;&|\s])(shutdown|reboot|poweroff|halt)\b/i, 'Power commands are never allowed.'],
  [/\bchmod\s+(-\w+\s+)*[0-7]*7[0-7]{2}\s+\/(\s|$)/, 'Changing permissions on / is never allowed.'],
];

/** Returns a plain reason string when the command must never run, otherwise null. --auto-approve cannot bypass this. */
export function hardBlock(line) {
  const flat = line.replace(/\\\n/g, ' ');
  for (const [re, why] of BLOCKS) if (re.test(flat)) return why;
  for (const seg of splitSegments(flat).segs) {
    const t = stripWrappers(tokens(seg));
    const cmd = t[0] ? path.basename(t[0]) : '';
    const rest = t.slice(1);
    if (cmd === 'rm') {
      const recursive = rest.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive');
      const targets = rest.filter((a) => !a.startsWith('-'));
      if (recursive && targets.some((a) => /(^|\/)\.git\/?$/.test(a) || /(^|\/)\.git\/(?!.*\/\.\.)/.test(a))) return 'Deleting the .git folder is never allowed.';
      if (recursive && targets.some((a) => /^(\/|~|\$HOME|\/\*|~\/|\.\.?)\/?\*?$/.test(a) || a === '/' || a === '~' || a === '$HOME')) return 'Recursive deletion of a root, home or parent folder is never allowed.';
    }
    if (cmd === 'git') {
      const sub = rest.find((a) => !a.startsWith('-')) ?? '';
      if (sub === 'push') {
        const args = rest.slice(rest.indexOf('push') + 1);
        const force = args.some((a) => a === '-f' || a === '--force' || a.startsWith('--force-with-lease') || a === '--force-if-includes' || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(a)) || args.some((a) => /^\+/.test(a));
        const del = args.some((a) => a === '--delete' || a === '-d' || /^:\S+/.test(a));
        const positional = args.filter((a) => !a.startsWith('-'));
        const refspecs = positional.slice(1);
        const branchOf = (r) => r.replace(/^\+/, '').split(':').pop().replace(/^refs\/heads\//, '');
        if (force || del) {
          if (!refspecs.length) return 'A force or delete push without an explicit non-default branch is never allowed (it could hit the default branch).';
          if (refspecs.some((r) => PROTECTED_BRANCH.test(branchOf(r)) || branchOf(r) === 'HEAD')) return 'Force-pushing or deleting a default or protected branch is never allowed.';
        }
      }
    }
  }
  return null;
}

/** Paths that a command may not mention at all (the runner's own data, credentials, key folders). */
export function touchesProtectedPath(line, protectedPaths) {
  const flat = line.replace(/\$HOME|~/g, process.env.HOME || '~');
  return protectedPaths.some((p) => p && flat.includes(p));
}

/** Resolve the approved workspace and the working directory; reject anything that escapes by .., symlink or a base outside the allowed one. */
export function resolveWorkspace({ allowedBase, workspaceRoot, cwd }) {
  let base;
  let root;
  try {
    base = fs.realpathSync(allowedBase);
    root = fs.realpathSync(workspaceRoot);
  } catch {
    return { ok: false, reason: 'The workspace does not exist.' };
  }
  if (root !== base && !root.startsWith(base + path.sep)) return { ok: false, reason: 'The workspace is outside the allowed workspace folder.' };
  let dir;
  try {
    dir = fs.realpathSync(path.resolve(/*turbopackIgnore: true*/ root, cwd || '.'));
  } catch {
    return { ok: false, reason: 'The working folder does not exist.' };
  }
  if (dir !== root && !dir.startsWith(root + path.sep)) return { ok: false, reason: 'The working folder is outside the approved workspace.' };
  return { ok: true, root, cwd: dir };
}

/** Which classes of this command are not covered by the approval. Empty array = fine. Plan mode is read-only. */
export function uncovered(classes, approval) {
  const allowed = new Set(approval.executionMode === 'plan' ? ['read'] : approval.commandClasses || []);
  return [...classes].filter((c) => !allowed.has(c));
}
