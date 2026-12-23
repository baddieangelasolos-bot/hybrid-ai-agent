// Credential files and device identity (T27). Secrets live in an owner-only file, never in start.sh, source, shell history or CLI args.
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, newId, readJson } from './util.mjs';

/** Throws a plain message when the file or its folder is readable by anyone but the owner. */
export function checkOwnerOnly(file) {
  const st = fs.statSync(file);
  if (st.mode & 0o077) throw new Error(file + ' must be readable only by you. Run: chmod 600 ' + file);
  const dst = fs.statSync(path.dirname(file));
  if (dst.mode & 0o077) throw new Error(path.dirname(file) + ' must be accessible only by you. Run: chmod 700 ' + path.dirname(file));
}

export function loadEnvFile(file) {
  checkOwnerOnly(file);
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

/** Random per-installation id, created once. */
export function getDeviceId(dataDir) {
  const f = path.join(dataDir, 'device.json');
  const d = readJson(f);
  if (d && /^dev_[A-Za-z0-9_-]{6,}$/.test(d.deviceId)) return d.deviceId;
  const deviceId = newId('dev');
  atomicWriteJson(f, { deviceId, createdAt: Date.now() });
  return deviceId;
}

export const MIN_SECRET = 32;
export const secretProblem = (name, v) => (!v ? name + ' is not set.' : String(v).length < MIN_SECRET ? name + ' must be at least ' + MIN_SECRET + ' characters.' : null);
