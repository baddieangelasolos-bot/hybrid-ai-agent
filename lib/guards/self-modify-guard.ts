import { NextResponse } from "next/server";

/**
 * Self-Modify Guard
 * Ensures only requests originating from the Self-Modifier agent
 * can trigger self-modification endpoints.
 *
 * The EDITH Self-Modifier pushes only to:
 *   repo: baddieangelasolos-bot/hybrid-ai-agent
 *   branch: EDITH-self-modifyer-agent
 */

/** Files that the Self-Modifier is NEVER allowed to modify. */
export const PROTECTED_PATHS = [
  'lib/orchestrator.ts',
  'lib/agents.ts',
  'lib/tools/index.ts',
  'app/api/chat/route.ts',
  'lib/failover.ts',
  'lib/security.ts',
  'lib/auth.ts',
  'lib/http.ts',
  'app/api/auth/route.ts',
  'app/api/settings/route.ts',
  'next.config.ts',
  '.gitignore',
  'package.json',
  'tsconfig.json',
  'app/layout.tsx',
  'app/page.tsx',
  'app/globals.css',
  'app/api/storage/route.ts',
  'lib/storage.ts',
  'lib/drive.ts',
] as const;

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PATHS.some((p) => path === p || path.startsWith(p.replace(/\.ts$/, '/') + '.'));
}

export function selfModifyGuard(req: Request): NextResponse | null {
  const auth = req.headers.get("authorization");
  const expected = process.env.SELF_MODIFIER_SECRET;

  if (!expected) {
    return NextResponse.json({ error: "Self-Modifier secret not configured" }, { status: 500 });
  }

  if (auth !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}

export async function requireSelfModifyAuth(req: Request): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const block = selfModifyGuard(req);
  if (block) return { ok: false, response: block };
  return { ok: true };
}

export function validateSkillPath(path: string): { ok: boolean; reason?: string } {
  if (!/^skills\/[a-z0-9-]+\/SKILL\.md$/.test(path)) {
    return { ok: false, reason: 'Invalid skill path. Expected skills/<slug>/SKILL.md' };
  }
  return { ok: true };
}

export function forbidDelete(action: string): { ok: boolean; reason?: string } {
  if (action === 'delete') {
    return { ok: false, reason: 'Delete operations are forbidden by self-modify guard' };
  }
  return { ok: true };
}

export function sanitizeSkillContent(content: string): string {
  return content.replace(/<script[\s\S]*?<\/script>/gi, '').trim();
}

export function validateSelfModifyPath(path: string): { ok: boolean; reason?: string } {
  if (isProtectedPath(path)) {
    return { ok: false, reason: `Path ${path} is protected and cannot be modified by the Self-Modifier` };
  }
  return { ok: true };
}