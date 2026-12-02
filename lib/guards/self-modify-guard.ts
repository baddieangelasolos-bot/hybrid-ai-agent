export const SKILL_PATH_RE = /^skills\/[a-z0-9-]+\/SKILL\.md$/

// Destructive command lines that must never appear in a committed skill file.
const DESTRUCTIVE_RE = /^\s*(rm\s+.*(-r|-rf|--recursive|--force)|rmdir|rd\s|del\s+.*\/q|git\s+rm|gh\s+repo\s+delete|git\s+push.*--force|curl\s.*\|\s*(sh|bash|zsh|dash)\s*$)/im

export function validateSkillPath(path: string): { ok: boolean; reason?: string } {
  if (!SKILL_PATH_RE.test(path)) return { ok: false, reason: 'Invalid skill path.' }
  return { ok: true }
}

export function forbidDelete(action: string): { ok: boolean; reason?: string } {
  if (action === 'delete') return { ok: false, reason: 'No delete allowed.' }
  return { ok: true }
}

export function stripDestructiveLines(content: string): string {
  return content.split('\n')
    .filter((line) => !DESTRUCTIVE_RE.test(line))
    .join('\n')
}

export function sanitizeSkillContent(content: string): string {
  let out = stripDestructiveLines(content)
  const SECRET_PATTERNS: RegExp[] = [
    /gsk_[A-Za-z0-9]{20,}/g,
    /AIza[0-9A-Za-z_-]{20,}/g,
    /gh[pousr]_[A-Za-z0-9]{20,}/g,
    /github_pat_[A-Za-z0-9_]{20,}/g,
    /sk-or-[A-Za-z0-9-]{10,}/g,
    /tvly-[A-Za-z0-9-]{10,}/g,
    /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
  ]
  for (const re of SECRET_PATTERNS) out = out.replace(re, '[redacted]')
  return out
}
