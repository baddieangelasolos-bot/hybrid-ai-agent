// Signed progress/completion callbacks (T26/T27). Events are written to disk first and kept until the cloud acknowledges them,
// so a network loss or a Vercel outage never loses a result. Retries use exponential backoff with jitter. A 401/403 stops retries
// (the credential is wrong) and is reported as UNAUTHORIZED; other 4xx answers move the event to dead/ because retrying cannot help.
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteJson, newId, readJson, signBody } from './util.mjs';

export class Outbox {
  constructor({ dir, url, secret, deviceId, fetchFn = globalThis.fetch, now = Date.now, random = Math.random, onAck = () => {}, log = () => {}, baseMs = 2000, maxMs = 300_000, maxAttempts = 30 }) {
    Object.assign(this, { dir, url, secret, deviceId, fetchFn, now, random, onAck, log, baseMs, maxMs, maxAttempts });
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.join(dir, 'dead'), { recursive: true, mode: 0o700 });
    this.authFailed = false;
    this.timer = null;
    this.busy = false;
    this.stopped = false;
  }
  pending() { return fs.readdirSync(this.dir).filter((f) => f.endsWith('.json')).length; }
  backoff(attempts) { return Math.round(Math.min(this.maxMs, this.baseMs * 2 ** attempts) * (0.5 + this.random() * 0.5)); }

  enqueue(type, payload) {
    const ev = { eventId: newId('evt'), type, payload, deviceId: this.deviceId, createdAt: this.now(), attempts: 0, nextAt: 0 };
    atomicWriteJson(path.join(this.dir, ev.eventId + '.json'), ev);
    this.kick(0);
    return ev.eventId;
  }

  body(ev) { return JSON.stringify({ eventId: ev.eventId, type: ev.type, deviceId: ev.deviceId, at: ev.createdAt, payload: ev.payload }); }
  async post(ev) {
    const ts = String(this.now());
    const body = this.body(ev);
    return this.fetchFn(this.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-edith-event-id': ev.eventId, 'x-edith-timestamp': ts, 'x-edith-signature': signBody(this.secret, ts, body) }, body, signal: AbortSignal.timeout(15_000), redirect: 'error' });
  }

  /** Best effort, not stored (heartbeats). */
  async sendNow(type, payload) {
    if (this.authFailed) return false;
    try {
      const r = await this.post({ eventId: newId('evt'), type, payload, deviceId: this.deviceId, createdAt: this.now() });
      if (r.status === 401 || r.status === 403) this.authFailed = true;
      return r.ok;
    } catch { return false; }
  }

  async pump() {
    if (this.busy || this.stopped || this.authFailed) return;
    this.busy = true;
    try {
      const files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.json')).sort();
      for (const f of files) {
        const file = path.join(this.dir, f);
        const ev = readJson(file);
        if (!ev) { fs.renameSync(file, path.join(this.dir, 'dead', f)); continue; }
        if (ev.nextAt > this.now()) continue;
        let status = 0;
        try { status = (await this.post(ev)).status; } catch { status = 0; }
        if (status >= 200 && status < 300) { fs.rmSync(file, { force: true }); try { this.onAck(ev); } catch { /* ignore */ } continue; }
        if (status === 401 || status === 403) { this.authFailed = true; this.log('callback rejected: UNAUTHORIZED, retries stopped'); break; }
        if (status >= 400 && status < 500 && status !== 429 && status !== 408) { fs.renameSync(file, path.join(this.dir, 'dead', f)); continue; }
        ev.attempts += 1;
        if (ev.attempts >= this.maxAttempts) { fs.renameSync(file, path.join(this.dir, 'dead', f)); continue; }
        ev.nextAt = this.now() + this.backoff(ev.attempts);
        atomicWriteJson(file, ev);
      }
    } finally {
      this.busy = false;
      this.reschedule();
    }
  }

  reschedule() {
    if (this.stopped || this.authFailed) return;
    const next = fs.readdirSync(this.dir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(this.dir, f))).filter(Boolean).map((e) => e.nextAt);
    if (!next.length) return;
    this.kick(Math.max(0, Math.min(...next) - this.now()));
  }
  kick(ms) {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.pump().catch((e) => this.log('outbox error', e.message)), ms);
    this.timer.unref?.();
  }
  /** After the owner re-pairs or rotates the secret. */
  resume(secret) { if (secret) this.secret = secret; this.authFailed = false; this.kick(0); }
  stop() { this.stopped = true; clearTimeout(this.timer); }
}
