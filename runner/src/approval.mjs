// Approval check (T27). The runner enforces approval itself: a dispatch without a valid, unexpired, signed approval for THIS
// device and workspace is refused, whatever the model said. The approval is created and signed by the Vercel side after the owner taps Approve.
import { safeEqual, signApproval } from './util.mjs';

export const MODES = ['plan', 'build'];
const REQUIRED = ['approvalId', 'taskId', 'userId', 'conversationId', 'deviceId', 'workspaceRoot', 'executionMode', 'approvedAt', 'expiresAt', 'actionSummary', 'sig'];
export const MAX_APPROVAL_MS = 24 * 60 * 60 * 1000;

export function validateApproval(a, { secret, deviceId, now = Date.now() }) {
  if (!a || typeof a !== 'object') return { ok: false, code: 'approval_missing', reason: 'This action needs your approval first.' };
  for (const k of REQUIRED) if (a[k] === undefined || a[k] === null || a[k] === '') return { ok: false, code: 'approval_invalid', reason: 'The approval is missing "' + k + '".' };
  if (!MODES.includes(a.executionMode)) return { ok: false, code: 'approval_invalid', reason: 'The approval has an unknown mode.' };
  if (a.commandClasses !== undefined && (!Array.isArray(a.commandClasses) || a.commandClasses.some((c) => typeof c !== 'string'))) return { ok: false, code: 'approval_invalid', reason: 'The approval has bad command classes.' };
  if (!safeEqual(signApproval(secret, a), a.sig)) return { ok: false, code: 'approval_invalid', reason: 'The approval signature is wrong.' };
  if (a.deviceId !== deviceId) return { ok: false, code: 'approval_wrong_device', reason: 'This approval is for a different device.' };
  const approvedAt = Number(a.approvedAt);
  const expiresAt = Number(a.expiresAt);
  if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt) || expiresAt - approvedAt > MAX_APPROVAL_MS) return { ok: false, code: 'approval_invalid', reason: 'The approval times are not valid.' };
  if (now >= expiresAt) return { ok: false, code: 'approval_expired', reason: 'The approval has expired. Ask for it again.' };
  if (approvedAt - now > 5 * 60 * 1000) return { ok: false, code: 'approval_invalid', reason: 'The approval is dated in the future.' };
  return { ok: true };
}

/** What is kept on the job record and sent back: no signature, nothing secret. */
export const approvalSummary = (a) => ({ approvalId: a.approvalId, taskId: a.taskId, conversationId: a.conversationId, executionMode: a.executionMode, expiresAt: a.expiresAt, actionSummary: String(a.actionSummary).slice(0, 300), commandClasses: a.commandClasses || [] });
