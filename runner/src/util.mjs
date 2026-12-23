// Small shared helpers for the runner: ids, constant-time compare, signatures, atomic writes. No dependencies.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const newId = (prefix) => prefix + '_' + randomBytes(9).toString('base64url');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Constant-time string compare. Both sides are hashed first so the lengths are always equal (timingSafeEqual needs that). */
export function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

/** JSON with sorted keys, so both sides sign exactly the same text. */
export function canonicalJson(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
}

const derive = (secret, label) => createHmac('sha256', secret).update(label).digest();

/** Approval signature: key derived from the shared secret with its own label, so it can never double as a request signature. */
export function signApproval(secret, approval) {
  const { sig: _sig, ...rest } = approval;
  return createHmac('sha256', derive(secret, 'edith-approval-v1')).update(canonicalJson(rest)).digest('hex');
}

/** Callback / event signature over "<timestamp>.<body>". */
export function signBody(secret, timestamp, body) {
  return 'sha256=' + createHmac('sha256', derive(secret, 'edith-callback-v1')).update(String(timestamp) + '.' + body).digest('hex');
}
export function verifyBody(secret, timestamp, body, signature, now = Date.now(), toleranceMs = 5 * 60 * 1000) {
  const t = Number(timestamp);
  if (!Number.isFinite(t) || Math.abs(now - t) > toleranceMs) return false;
  return safeEqual(signBody(secret, timestamp, body), String(signature));
}

/** Write a file so a reader sees the old or the new content, never half of it. */
export function atomicWrite(file, text, mode = 0o600) {
  const tmp = file + '.' + process.pid + '.' + randomBytes(4).toString('hex') + '.tmp';
  const fd = fs.openSync(tmp, 'w', mode);
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
  try {
    const dfd = fs.openSync(path.dirname(file), 'r');
    try {
      fs.fsyncSync(dfd);
    } finally {
      fs.closeSync(dfd);
    }
  } catch {
    /* some file systems cannot fsync a directory; the rename is still atomic */
  }
}
export const atomicWriteJson = (file, obj) => atomicWrite(file, JSON.stringify(obj, null, 1) + '\n');
export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
