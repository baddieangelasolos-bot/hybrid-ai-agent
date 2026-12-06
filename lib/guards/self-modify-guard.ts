import { getRequestContext } from "@vercel/next";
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
