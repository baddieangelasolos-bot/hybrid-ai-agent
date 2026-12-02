import { ghConfig } from '../tools/github';
import { validatePath, redactSecrets } from '../security';
import { errMsg } from '../http';

export interface InstallResult {
  ok: boolean;
  message: string;
  path?: string;
}

/**
 * Compiles a skill from ingested repo data and writes it to the local skills/ directory.
 * This is path-locked and enforced via GitHub Contents API.
 */
export async function installSkill(slug: string, content: string): Promise<InstallResult> {
  const path = `skills/${slug}/SKILL.md`;
  
  // Guardrails
  if (!/^[a-z0-9-]+$/.test(slug)) return { ok: false, message: 'Invalid skill slug.' };
  const v = validatePath(path);
  if (!v.ok) return { ok: false, message: v.reason };

  try {
    const { token, repo, branch } = ghConfig();
    
    // 1. Get existing file SHA if it exists (for update)
    let sha: string | undefined;
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${branch}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        sha = data.sha;
      }
    } catch { /* ignore */ }

    // 2. PUT the new content
    const res = await fetch(`https://api.github.com/repos/${repo}/contents/${path}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `feat(skill): install ${slug}`,
        content: Buffer.from(content).toString('base64'),
        branch,
        sha,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GitHub error ${res.status}: ${redactSecrets(text)}`);
    }

    return { ok: true, message: `Skill '${slug}' installed successfully at ${path}.`, path };
  } catch (e) {
    return { ok: false, message: `Installation failed: ${errMsg(e)}` };
  }
}
