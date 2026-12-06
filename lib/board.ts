/** The whiteboard is one plain-text note the user and the agents both edit. Shared by the server tool and the client. */
export const BOARD_MAX = 12000;

export type BoardOp = { op: 'append'; text: string } | { op: 'replace'; text: string } | { op: 'edit'; find: string; replace: string };
export type BoardResult = { ok: true; text: string } | { ok: false; error: string };

export function applyBoardOp(cur: string, op: BoardOp): BoardResult {
  let next: string;
  if (op.op === 'append') {
    const add = op.text.trim();
    if (!add) return { ok: false, error: 'There is nothing to add.' };
    next = cur.trim() ? cur.replace(/\s+$/, '') + '\n\n' + add : add;
  } else if (op.op === 'replace') {
    next = op.text;
  } else {
    if (!op.find) return { ok: false, error: 'Say which text to replace.' };
    const at = cur.indexOf(op.find);
    if (at < 0) return { ok: false, error: 'That text is not on the whiteboard (it may have been changed).' };
    next = cur.slice(0, at) + op.replace + cur.slice(at + op.find.length);
  }
  if (next.length > BOARD_MAX) return { ok: false, error: 'The whiteboard would be over ' + BOARD_MAX.toLocaleString() + ' characters. Shorten it first.' };
  return { ok: true, text: next };
}
