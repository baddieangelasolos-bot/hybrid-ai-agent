import { unzipSync } from 'fflate';

/* Safe zip extraction. Nothing is ever written to a disk: files are decoded in memory and only text is kept. */

export interface ArchivePolicy {
  maxArchiveBytes: number;
  maxTotalBytes: number;
  maxFileBytes: number;
  maxFiles: number;
  maxDepth: number;
  /** A file that unpacks to more than this many times its packed size (and over 1 MB) marks the whole archive as a zip bomb. */
  maxRatio: number;
}

export const DEFAULT_POLICY: ArchivePolicy = { maxArchiveBytes: 8 * 1024 * 1024, maxTotalBytes: 25 * 1024 * 1024, maxFileBytes: 2 * 1024 * 1024, maxFiles: 400, maxDepth: 8, maxRatio: 200 };

export class ArchiveError extends Error {}

export interface ArchiveFile {
  path: string;
  size: number;
  bytes: Uint8Array;
}
export interface ArchiveSkip {
  path: string;
  reason: string;
}
export interface Extracted {
  files: ArchiveFile[];
  skipped: ArchiveSkip[];
}

const SECRET_NAME = /(^|\/)(\.env(\..*)?|\.npmrc|\.netrc|\.pgpass|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|credentials(\.json)?|[^/]*\.(pem|key|p12|pfx|keystore|jks))$/i;
const NESTED = /\.(zip|7z|rar|tar|gz|tgz|bz2|xz|jar|war|apk|iso|dmg)$/i;
const IGNORED_DIR = /(^|\/)(__MACOSX|node_modules|\.git|\.next|dist|build|\.venv|venv|__pycache__|\.idea|\.vscode)\//;
const IGNORED_FILE = /(^|\/)(\.DS_Store|Thumbs\.db)$/;
const BIDI = /[\u202a-\u202e\u2066-\u2069]/;

/** Returns a clean relative path, or null when the name could escape the archive or is otherwise unsafe. */
export function safePath(raw: string): string | null {
  if (!raw || raw.length > 400 || /[\u0000-\u001f]/.test(raw) || BIDI.test(raw)) return null;
  const p = raw.replace(/\\/g, '/');
  if (p.startsWith('/') || /^[a-zA-Z]:/.test(p)) return null;
  const parts: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..' || seg.length > 120) return null;
    parts.push(seg);
  }
  return parts.length > 0 ? parts.join('/') : null;
}

const mb = (n: number) => (n / 1048576).toFixed(n % 1048576 === 0 ? 0 : 1) + ' MB';

export function extractZip(data: Uint8Array, policy: ArchivePolicy = DEFAULT_POLICY): Extracted {
  if (data.length > policy.maxArchiveBytes) throw new ArchiveError('The zip is larger than ' + mb(policy.maxArchiveBytes) + '. Send a smaller one.');
  if (data.length < 22 || data[0] !== 0x50 || data[1] !== 0x4b) throw new ArchiveError('This is not a valid zip file.');
  const skipped: ArchiveSkip[] = [];
  const accepted = new Map<string, string>();
  const seen = new Set<string>();
  let total = 0;
  let count = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(data, {
      filter: (f) => {
        if (f.name.endsWith('/')) return false;
        const path = safePath(f.name);
        if (!path) {
          skipped.push({ path: f.name.slice(0, 120), reason: 'unsafe path' });
          return false;
        }
        if (IGNORED_DIR.test(path) || IGNORED_FILE.test(path)) {
          skipped.push({ path, reason: 'ignored folder or system file' });
          return false;
        }
        if (SECRET_NAME.test(path)) {
          skipped.push({ path, reason: 'may contain secrets' });
          return false;
        }
        if (NESTED.test(path)) {
          skipped.push({ path, reason: 'nested archive (not opened)' });
          return false;
        }
        if (path.split('/').length - 1 > policy.maxDepth) {
          skipped.push({ path, reason: 'folders nested deeper than ' + policy.maxDepth });
          return false;
        }
        if (seen.has(path)) {
          skipped.push({ path, reason: 'duplicate path' });
          return false;
        }
        if (f.size > 0 && f.originalSize > 1_000_000 && f.originalSize / f.size > policy.maxRatio) throw new ArchiveError('This zip looks like a zip bomb (a file unpacks to ' + Math.round(f.originalSize / f.size) + 'x its size), so it was not opened.');
        if (f.originalSize > policy.maxFileBytes) {
          skipped.push({ path, reason: 'larger than ' + mb(policy.maxFileBytes) });
          return false;
        }
        if (count >= policy.maxFiles) {
          skipped.push({ path, reason: 'more than ' + policy.maxFiles + ' files' });
          return false;
        }
        total += f.originalSize;
        if (total > policy.maxTotalBytes) throw new ArchiveError('The zip unpacks to more than ' + mb(policy.maxTotalBytes) + ', so it was not opened.');
        count++;
        seen.add(path);
        accepted.set(f.name, path);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ArchiveError) throw e;
    throw new ArchiveError('The zip is damaged or password protected, so it could not be opened.');
  }
  const files: ArchiveFile[] = [];
  for (const [name, bytes] of Object.entries(raw)) {
    const path = accepted.get(name);
    if (!path) continue;
    if (bytes.length > policy.maxFileBytes) {
      skipped.push({ path, reason: 'larger than ' + mb(policy.maxFileBytes) });
      continue;
    }
    files.push({ path, size: bytes.length, bytes });
  }
  return { files, skipped };
}

/* ------------------------------ text vs binary ------------------------------ */

const BINARY_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|tiff?|heic|mp3|wav|m4a|ogg|flac|aac|mp4|mov|avi|mkv|webm|pdf|woff2?|ttf|otf|eot|exe|dll|so|dylib|bin|class|o|a|pyc|wasm|sqlite|db|psd|ai)$/i;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|js|jsx|mjs|cjs|ts|tsx|py|java|kt|c|h|cpp|hpp|cs|go|rs|php|rb|swift|sql|yml|yaml|xml|svg|log|sh|bash|zsh|bat|ps1|html?|css|scss|less|ini|toml|cfg|conf|tex|srt|vtt|gradle|properties|lock|gitignore|dockerignore|editorconfig|env\.example)$/i;
const TEXT_BARE = /(^|\/)(readme|license|licence|makefile|dockerfile|procfile|gemfile|rakefile|cname|changelog|authors|notice|todo)$/i;

export function isTextBytes(path: string, bytes: Uint8Array): boolean {
  if (BINARY_EXT.test(path)) return false;
  const head = bytes.subarray(0, 4096);
  if (head.includes(0)) return false;
  if (TEXT_EXT.test(path) || TEXT_BARE.test(path)) return true;
  const s = new TextDecoder('utf-8', { fatal: false }).decode(head);
  let bad = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 0xfffd) bad++;
  return s.length === 0 || bad / s.length < 0.02;
}

const fmtSize = (n: number) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

/* ------------------------------- agent-facing text ------------------------------- */

export interface ArchiveText {
  text: string;
  /** Files whose content went into the text. */
  included: number;
  /** Text files that did not fit the size budget (listed but not included). */
  omitted: number;
  note: string;
}

const PRIORITY = /(^|\/)(readme[^/]*|package\.json|pyproject\.toml|requirements\.txt|tsconfig\.json|dockerfile|makefile|cargo\.toml|go\.mod|pom\.xml|build\.gradle|composer\.json)$/i;

/**
 * Builds the text an agent receives for a zip: a file tree, then file contents in blocks of
 * "=== FILE path [N] ===" followed by exactly N characters. The N makes the format safe to parse back
 * even when a file itself contains the end marker.
 * `textOf` turns one file into text (or null for binary files); it is injected so Office documents can be read too.
 */
export function formatArchive(name: string, ex: Extracted, textOf: (f: ArchiveFile) => string | null, budget = 110_000, perFile = 20_000): ArchiveText {
  const files = [...ex.files].sort((a, b) => a.path.localeCompare(b.path));
  const total = files.reduce((n, f) => n + f.size, 0);
  const lines: string[] = [];
  lines.push('Archive "' + name + '": ' + files.length + ' file' + (files.length === 1 ? '' : 's') + ', ' + fmtSize(total) + ' unpacked.' + (ex.skipped.length > 0 ? ' ' + ex.skipped.length + ' skipped.' : ''));
  lines.push('File tree (paths below are relative to the archive root):');
  const LIST = 300;
  for (const f of files.slice(0, LIST)) lines.push(f.path.slice(0, 140) + ' (' + fmtSize(f.size) + ')');
  if (files.length > LIST) lines.push('... and ' + (files.length - LIST) + ' more files');
  if (ex.skipped.length > 0) {
    const byReason = new Map<string, string[]>();
    for (const s of ex.skipped) byReason.set(s.reason, [...(byReason.get(s.reason) ?? []), s.path]);
    lines.push('Skipped:');
    for (const [reason, paths] of byReason) lines.push('- ' + reason + ': ' + paths.slice(0, 6).map((p) => p.slice(0, 80)).join(', ') + (paths.length > 6 ? ' and ' + (paths.length - 6) + ' more' : ''));
  }
  let used = lines.join('\n').length;
  const texts = new Map<string, string>();
  for (const f of files) {
    const t = textOf(f);
    if (t !== null) texts.set(f.path, t);
  }
  const order = [...texts.keys()].sort((a, b) => Number(!PRIORITY.test(a)) - Number(!PRIORITY.test(b)) || (texts.get(a)?.length ?? 0) - (texts.get(b)?.length ?? 0) || a.localeCompare(b));
  const blocks: string[] = [];
  let included = 0;
  const left: string[] = [];
  for (const path of order) {
    let t = texts.get(path) ?? '';
    if (t.length > perFile) t = t.slice(0, perFile);
    const block = '=== FILE ' + path + ' [' + t.length + '] ===\n' + t + '\n=== END FILE ===';
    if (used + block.length + 2 > budget) {
      left.push(path);
      continue;
    }
    blocks.push(block);
    used += block.length + 2;
    included++;
  }
  const binary = files.filter((f) => !texts.has(f.path)).length;
  if (left.length > 0) lines.push('Not included (message size budget): ' + left.slice(0, 20).join(', ') + (left.length > 20 ? ' and ' + (left.length - 20) + ' more' : '') + '. Tell the user which of them to attach on its own.');
  if (binary > 0) lines.push(binary + ' binary file' + (binary === 1 ? '' : 's') + ' (images, PDFs, media) are listed in the tree but not read.');
  const text = lines.join('\n') + (blocks.length > 0 ? '\n\n' + blocks.join('\n\n') : '');
  return { text, included, omitted: left.length, note: 'Archive: ' + files.length + ' files, ' + included + ' read' };
}

export interface ParsedFile {
  path: string;
  content: string;
}

/** Reads the "=== FILE path [N] ===" blocks back out of text made by formatArchive. */
export function parseArchiveFiles(text: string): ParsedFile[] {
  const out: ParsedFile[] = [];
  const head = /^=== FILE (.+?) \[(\d+)\] ===\n/gm;
  let m: RegExpExecArray | null;
  while ((m = head.exec(text))) {
    const len = Number(m[2]);
    const start = m.index + m[0].length;
    if (len > 5_000_000 || start + len > text.length) continue;
    out.push({ path: m[1], content: text.slice(start, start + len) });
    head.lastIndex = start + len;
  }
  return out;
}
