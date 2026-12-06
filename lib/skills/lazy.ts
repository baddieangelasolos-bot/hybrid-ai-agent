import { SKILLS, type AgentSkill } from '../skills';
import { ghConfig } from '../tools/github';

const CACHE_TTL = 60 * 1000; // 1 minute
let cachedList: AgentSkill[] | null = null;
let lastFetch = 0;

function skillFromMarkdown(path: string, content: string): AgentSkill | null {
  const slug = path.split('/')[1];
  if (!slug) return null;
  const idMatch = content.match(/^#\s+(.+)$/m);
  const label = idMatch ? idMatch[1].trim() : slug;
  const hintMatch = content.match(/^>\s*(.+)$/m);
  const hint = hintMatch ? hintMatch[1].trim() : 'Custom skill';
  return {
    id: slug,
    command: `/${slug}`,
    label,
    hint,
    prompt: content,
    agent: 'coder',
  };
}

/**
 * Lazily lists all available skills, including those committed to skills/<slug>/SKILL.md
 * in the hybrid-ai-agent repo via GitHub. Falls back to the static list.
 */
export async function listSkillsLazy(): Promise<AgentSkill[]> {
  if (cachedList && Date.now() - lastFetch < CACHE_TTL) return cachedList;

  let discovered: AgentSkill[] = [...SKILLS];

  try {
    const { token, repo, branch } = ghConfig();
    const res = await fetch(
      `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const data = await res.json() as { tree: { path: string; type: string; sha: string }[] };
      const skillFiles = data.tree.filter(
        (t) => t.type === 'blob' && /^skills\/[a-z0-9-]+\/SKILL\.md$/.test(t.path)
      );
      for (const file of skillFiles) {
        try {
          const fileRes = await fetch(
            `https://api.github.com/repos/${repo}/contents/${encodeURIComponent(file.path)}?ref=${encodeURIComponent(branch)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (fileRes.ok) {
            const fileData = await fileRes.json() as { content?: string; encoding?: string };
            if (fileData.encoding === 'base64' && typeof fileData.content === 'string') {
              const text = Buffer.from(fileData.content, 'base64').toString('utf8');
              const skill = skillFromMarkdown(file.path, text);
              if (skill) {
                // Custom skills override static ones with same id
                discovered = discovered.filter((s) => s.id !== skill.id);
                discovered.push(skill);
              }
            }
          }
        } catch { /* skip individual file errors */ }
      }
    }
  } catch {
    // GitHub not configured or unreachable: keep static list
  }

  cachedList = discovered;
  lastFetch = Date.now();
  return cachedList;
}

/**
 * Loads a specific skill's full prompt/body.
 */
export async function loadSkill(slug: string): Promise<AgentSkill | null> {
  const skills = await listSkillsLazy();
  return skills.find((s) => s.id === slug) || null;
}

/**
 * Clears the lazy skill cache so newly installed skills are discovered immediately.
 */
export function invalidateSkillsCache(): void {
  cachedList = null;
  lastFetch = 0;
}