export const SKILL_PATH_RE = /^skills\/[a-z0-9-]+\/SKILL\.md$/

export function validateSkillPath(path: string): { ok: boolean; reason?: string } {
  if (!SKILL_PATH_RE.test(path)) return { ok: false, reason: 'Invalid skill path.' }
  return { ok: true }
}

export function forbidDelete(action: string): { ok: boolean; reason?: string } {
  if (action === 'delete') return { ok: false, reason: 'No delete allowed.' }
  return { ok: true }
}

export function sanitizeSkillContent(content: string): string {
  return content.replace(/github_pat_[A-Za-z0-9_]{20,}/g, '[redacted]')
}
