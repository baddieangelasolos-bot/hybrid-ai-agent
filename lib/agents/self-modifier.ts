import { validateSkillPath, forbidDelete, sanitizeSkillContent } from '../guards/self-modify-guard'
import { invalidateSkillsCache } from '../skills/lazy'
import { selfModGithubConfig } from '../selfmod'
import { errMsg } from '../http'

export interface InstallResult {
  ok: boolean;
  message: string;
  path?: string;
}

/**
 * Compiles a skill from ingested repo data and writes it to the hybrid-ai-agent repo
 * via GitHub Contents API. Path-locked to skills/<slug>/SKILL.md, no delete, sanitized.
 * Uses the Self-Modifier's own tokens and branch (SELFMOD_GITHUB_TOKEN, EDITH-self-modifyer-agent).
 */
export async function installSkill(slug: string, content: string): Promise<InstallResult> {
  const path = `skills/${slug}/SKILL.md`;

  // Guardrails
  if (!/^[a-z0-9-]+$/.test(slug)) return { ok: false, message: 'Invalid skill slug.' }
  const vp = validateSkillPath(path);
  if (!vp.ok) return { ok: false, message: vp.reason ?? 'Invalid skill path.' }
  const fd = forbidDelete('write');
  if (!fd.ok) return { ok: false, message: fd.reason ?? 'Delete forbidden.' }

  const safeContent = sanitizeSkillContent(content);

  try {
    const { token, repo, branch } = selfModGithubConfig();
    // 1. Get existing file SHA if it exists (for update)
    let sha: string | undefined;
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/contents/${encodeURIComponent(path)}?ref=${encodeURIComponent(branch)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        sha = data.sha;
      }
    } catch { /* ignore */ }

    // 2. PUT the new content
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/${encodeURIComponent(path)}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `feat(skill): install ${slug}`,
        content: Buffer.from(safeContent).toString('base64'),
        branch,
        sha,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitHub error ${res.status}: ${text.slice(0, 300)}`);
    }

    // 3. Invalidate lazy skill cache so new skill is immediately discoverable
    invalidateSkillsCache();

    return { ok: true, message: `Skill '${slug}' installed successfully at ${path}.`, path };
  } catch (e) {
    return { ok: false, message: `Installation failed: ${errMsg(e)}` };
  }
}