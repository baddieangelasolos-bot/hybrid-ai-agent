// Secret redaction for logs, callbacks and anything that leaves the runner. Patterns, not a promise: a secret written in an
// unusual form can slip through, so secrets must also never be put in the child environment (see jobs.mjs, ENV_ALLOW).
const PATTERNS = [
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
  /((?:token|secret|password|passwd|api[_-]?key)["']?\s*[:=]\s*["']?)[^\s"']{8,}/gi,
];
export function redact(text, extra = []) {
  let out = String(text);
  for (const s of extra) if (s && String(s).length >= 8) out = out.split(String(s)).join('***');
  for (const re of PATTERNS) out = out.replace(re, (m, p1) => (typeof p1 === 'string' && p1 ? p1 + '***' : '***'));
  return out;
}
