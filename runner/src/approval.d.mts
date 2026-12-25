export function validateApproval(a: unknown, ctx: { secret: string; deviceId: string; now?: number }): { ok: boolean; code?: string; reason?: string };
