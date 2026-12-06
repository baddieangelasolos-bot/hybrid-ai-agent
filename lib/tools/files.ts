import { tool, type UIMessage } from 'ai';
import { z } from 'zod';
import { parseArchiveFiles, safePath } from '../archive';
import { parseFileMark } from '../markers';

interface PartLike {
  type: string;
  text?: string;
  state?: string;
  output?: Record<string, unknown>;
}

const MAX_FILES = 800;
const MAX_WRITE = 100_000;
const stem = (n: string) => n.replace(/\.zip$/i, '').replace(/[\\/]/g, '-') || 'archive';

/**
 * A virtual workspace built from the conversation itself: every text file or unpacked zip the user attached, with
 * earlier fsWrite / fsEdit results replayed on top. Nothing here touches a real disk or the repository.
 */
export function collectFiles(messages: UIMessage[]): Map<string, string> {
  const files = new Map<string, string>();
  for (const m of messages) {
    const parts = m.parts as unknown as PartLike[];
    if (m.role === 'user') {
      for (const p of parts) {
        if (p.type !== 'text' || !p.text) continue;
        const mark = parseFileMark(p.text);
        if (!mark) continue;
        if (/^=== FILE .+ \[\d+\] ===$/m.test(mark.body)) {
          for (const f of parseArchiveFiles(mark.body)) if (files.size < MAX_FILES) files.set(stem(mark.name) + '/' + f.path, f.content);
        } else if (mark.body.startsWith('```\n')) {
          const inner = mark.body.slice(4).replace(/\n```$/, '');
          let name = mark.name.replace(/[\\/]/g, '-');
          for (let n = 2; files.has(name); n++) name = mark.name + ' (' + n + ')';
          if (files.size < MAX_FILES) files.set(name, inner);
        }
      }
    } else {
      for (const p of parts) {
        if (p.state !== 'output-available' || !p.output || p.output.ok !== true) continue;
        const o = p.output;
        if (p.type === 'tool-fsWrite' && typeof o.path === 'string' && typeof o.content === 'string') files.set(o.path, o.content);
        if (p.type === 'tool-fsEdit' && typeof o.path === 'string' && files.has(o.path)) {
          const cur = files.get(o.path) ?? '';
          const find = String(o.find ?? '');
          const rep = String(o.replace ?? '');
          if (find) files.set(o.path, o.all === true ? cur.split(find).join(rep) : cur.replace(find, () => rep));
        }
      }
    }
  }
  return files;
}

/** Glob: * and ? stay inside a folder, ** crosses folders. A pattern without "/" matches the file name anywhere. */
export function globToRegExp(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', 'i');
}

const matches = (pattern: string, path: string) => (pattern.includes('/') ? globToRegExp(pattern).test(path) : globToRegExp(pattern).test(path.split('/').pop() ?? path));
const risky = (src: string) => src.length > 200 || /\([^)]*[+*][^)]*\)[+*{]|\\\d/.test(src);

export function makeFileTools(messages: UIMessage[]) {
  const files = collectFiles(messages);

  const fsList = tool({
    description: 'Lists files the user attached in this chat (including files inside unpacked zips). Optional glob such as *.ts or src/**/*.py. Files you created with fsWrite are listed too. This is a virtual workspace: it never touches GitHub or the real app.',
    inputSchema: z.object({ pattern: z.string().max(200).optional() }),
    execute: async ({ pattern }) => {
      const all = [...files.keys()].filter((p) => !pattern || matches(pattern, p)).sort();
      return { ok: true, count: all.length, files: all.slice(0, 300).map((p) => ({ path: p, chars: files.get(p)?.length ?? 0 })), truncated: all.length > 300 };
    },
  });

  const fsGrep = tool({
    description: 'Searches inside the attached files. By default the query is plain text; set regex true for a regular expression. Returns matching lines with file and line number.',
    inputSchema: z.object({ query: z.string().min(1).max(200), regex: z.boolean().optional(), ignoreCase: z.boolean().optional(), glob: z.string().max(200).optional(), maxResults: z.number().int().min(1).max(100).optional() }),
    execute: async ({ query, regex, ignoreCase, glob, maxResults }) => {
      let re: RegExp | null = null;
      if (regex) {
        if (risky(query)) return { ok: false, error: 'That regular expression is too complex. Use a simpler one or plain text.' };
        try {
          re = new RegExp(query, ignoreCase ? 'i' : '');
        } catch {
          return { ok: false, error: 'That is not a valid regular expression.' };
        }
      }
      const needle = ignoreCase ? query.toLowerCase() : query;
      const limit = maxResults ?? 40;
      const hits: { path: string; line: number; text: string }[] = [];
      let scanned = 0;
      outer: for (const [path, content] of files) {
        if (glob && !matches(glob, path)) continue;
        const lines = content.split('\n');
        for (let n = 0; n < lines.length; n++) {
          const line = lines[n].slice(0, 2000);
          scanned += line.length;
          if (scanned > 3_000_000) break outer;
          const hit = re ? re.test(line) : (ignoreCase ? line.toLowerCase() : line).includes(needle);
          if (hit) {
            hits.push({ path, line: n + 1, text: line.slice(0, 300) });
            if (hits.length >= limit) break outer;
          }
        }
      }
      return { ok: true, count: hits.length, hits, capped: hits.length >= limit };
    },
  });

  const fsRead = tool({
    description: 'Reads one attached (or fsWrite-created) file with line numbers. Use startLine/endLine for a slice of a big file.',
    inputSchema: z.object({ path: z.string().min(1).max(400), startLine: z.number().int().min(1).optional(), endLine: z.number().int().min(1).optional() }),
    execute: async ({ path, startLine, endLine }) => {
      const content = files.get(path);
      if (content === undefined) return { ok: false, error: 'No file called "' + path + '". Use fsList to see the paths.' };
      const lines = content.split('\n');
      const from = Math.max(1, startLine ?? 1);
      const to = Math.min(lines.length, endLine ?? lines.length);
      let out = '';
      for (let n = from; n <= to; n++) {
        const row = n + '\t' + lines[n - 1] + '\n';
        if (out.length + row.length > 60_000) return { ok: true, path, totalLines: lines.length, from, to: n - 1, text: out, truncated: true };
        out += row;
      }
      return { ok: true, path, totalLines: lines.length, from, to, text: out, truncated: false };
    },
  });

  const fsWrite = tool({
    description: 'Creates or overwrites a file in this chat\'s virtual workspace. The file is NOT saved anywhere real: use it to draft or transform files, then show the result with renderMultiFileWorkspace or copyToClipboard.',
    inputSchema: z.object({ path: z.string().min(1).max(400), content: z.string().max(MAX_WRITE) }),
    execute: async ({ path, content }) => {
      const p = safePath(path);
      if (!p) return { ok: false, error: 'That path is not allowed. Use a relative path like notes/todo.md.' };
      if (files.size >= MAX_FILES && !files.has(p)) return { ok: false, error: 'Too many files in the workspace.' };
      const created = !files.has(p);
      files.set(p, content);
      return { ok: true, path: p, created, chars: content.length, content };
    },
  });

  const fsEdit = tool({
    description: 'Replaces exact text inside a workspace file. "find" must match exactly once unless replaceAll is true. Read the file first so the text is exact.',
    inputSchema: z.object({ path: z.string().min(1).max(400), find: z.string().min(1).max(20000), replace: z.string().max(20000), replaceAll: z.boolean().optional() }),
    execute: async ({ path, find, replace, replaceAll }) => {
      const cur = files.get(path);
      if (cur === undefined) return { ok: false, error: 'No file called "' + path + '".' };
      const count = cur.split(find).length - 1;
      if (count === 0) return { ok: false, error: 'That text was not found. Read the file again and copy it exactly.' };
      if (count > 1 && !replaceAll) return { ok: false, error: 'That text appears ' + count + ' times. Add more surrounding text, or set replaceAll to true.' };
      const next = replaceAll ? cur.split(find).join(replace) : cur.replace(find, () => replace);
      if (next.length > MAX_WRITE) return { ok: false, error: 'The file would be too large.' };
      files.set(path, next);
      return { ok: true, path, replacements: replaceAll ? count : 1, chars: next.length, find, replace, all: replaceAll === true };
    },
  });

  return { fsList, fsGrep, fsRead, fsWrite, fsEdit };
}
