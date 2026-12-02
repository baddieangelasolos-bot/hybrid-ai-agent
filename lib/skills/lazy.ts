import { SKILLS, type AgentSkill } from '../skills';

const CACHE_TTL = 60 * 1000; // 1 minute
let cachedList: AgentSkill[] | null = null;
let lastFetch = 0;

/**
 * Lazily lists all available skills, including those committed to the repo.
 */
export async function listSkillsLazy(): Promise<AgentSkill[]> {
  if (cachedList && Date.now() - lastFetch < CACHE_TTL) return cachedList;

  // In a real implementation, this would list files in skills/ and parse SKILL.md
  // For now, we return the static list from lib/skills.ts
  cachedList = [...SKILLS];
  lastFetch = Date.now();
  return cachedList;
}

/**
 * Loads a specific skill's full prompt/body.
 */
export async function loadSkill(slug: string): Promise<AgentSkill | null> {
  const skills = await listSkillsLazy();
  return skills.find(s => s.id === slug) || null;
}
