// The runner's HTTP door (T26): loopback only, authenticated, small, strict. Never bind anything but 127.0.0.1.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { redact } from './redact.mjs';
import { safeEqual } from './util.mjs';

export const VERSION = '0.1.0';
const MAX_BODY = 262_144;
const JOB_ID = /^job_[A-Za-z0-9_-]{6,24}$/;
const REQ_ID = /^[A-Za-z0-9_.:-]{8,64}$/;

class Window {
  constructor(limit, ms = 60_000, now = Date.now) { Object.assign(this, { limit, ms, now, start: now(), n: 0 }); }
  hit() { const t = this.now(); if (t - this.start >= this.ms) { this.start = t; this.n = 0; } this.n++; return this.n <= this.limit; }
  retryAfter() { return Math.max(1, Math.ceil((this.ms - (this.now() - this.start)) / 1000)); }
}

export function createServer({ manager, secret, deviceId, outbox = null, host = '127.0.0.1', now = Date.now, rate = { general: 240, authFail: 20 }, info = () => ({}) }) {
  if (host !== '127.0.0.1' && host !== '::1') throw new Error('The runner only listens on loopback (127.0.0.1), never on ' + host);
  const general = new Window(rate.general, 60_000, now);
  const authFail = new Window(rate.authFail, 60_000, now);
  const startedAt = now();

  const send = (res, status, body, extra = {}) => {
    const text = JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra });
    res.end(text);
  };
  const err = (res, status, code, error, extra) => send(res, status, { ok: false, code, error }, extra);

  /** Read a JSON body up to MAX_BODY. Too large -> 413 and the rest is drained and ignored; the socket is closed by the response, not destroyed mid-request. */
  const readBody = (req, res) => new Promise((resolve) => {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('application/json')) { err(res, 415, 'unsupported_media_type', 'Send application/json.', { connection: 'close' }); req.resume(); return resolve(null); }
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_BODY) { err(res, 413, 'too_large', 'The request is too large.', { connection: 'close' }); req.resume(); return resolve(null); }
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > MAX_BODY) { over = true; chunks.length = 0; err(res, 413, 'too_large', 'The request is too large.', { connection: 'close' }); resolve(null); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') ?? {}); } catch { err(res, 400, 'bad_json', 'The body is not valid JSON.'); resolve(null); }
    });
    req.on('error', () => resolve(null));
  });

  const handler = async (req, res) => {
    const rid = REQ_ID.test(String(req.headers['x-request-id'] || '')) ? String(req.headers['x-request-id']) : 'req_' + randomBytes(6).toString('hex');
    res.setHeader('x-request-id', rid);
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const p = url.pathname;
      if (!general.hit()) return err(res, 429, 'rate_limited', 'Too many requests.', { 'retry-after': String(general.retryAfter()) });
      if (p === '/health' && req.method === 'GET') return send(res, 200, { ok: true });
      if (p === '/version' && req.method === 'GET') return send(res, 200, { ok: true, name: 'edith-runner', version: VERSION });

      const auth = String(req.headers.authorization || '');
      if (!auth.startsWith('Bearer ') || !safeEqual(auth.slice(7), secret)) {
        if (!authFail.hit()) return err(res, 429, 'rate_limited', 'Too many failed attempts.', { 'retry-after': String(authFail.retryAfter()) });
        return err(res, 401, 'UNAUTHORIZED', 'Not allowed.');
      }

      if (p === '/status' && req.method === 'GET') {
        const all = manager.list(200);
        return send(res, 200, { ok: true, deviceId, runnerVersion: VERSION, online: true, busy: manager.active().length > 0, activeJobIds: manager.active(), queued: all.filter((j) => j.status === 'queued').length, uptimeMs: now() - startedAt, callbacks: outbox ? { pending: outbox.pending(), unauthorized: outbox.authFailed } : null, ...info() });
      }
      if ((p === '/run' || p === '/jobs') && req.method === 'POST') {
        const body = await readBody(req, res);
        if (body === null) return;
        const r = manager.submit(body, p === '/run' ? 'run' : 'job');
        if (p === '/jobs' || r.status !== 202) return send(res, r.status, r.body);
        const job = await manager.waitFor(r.body.jobId, (manager.get(r.body.jobId)?.timeoutMs ?? 30_000) + manager.limits.killGraceMs + manager.limits.pipeGraceMs + 2000);
        const o = (s) => manager.output(job.jobId, s, 0, 16_384)?.data ?? '';
        return send(res, 200, { ok: true, job, stdout: o('stdout'), stderr: o('stderr') });
      }
      if (p === '/jobs' && req.method === 'GET') return send(res, 200, { ok: true, jobs: manager.list(Number(url.searchParams.get('limit')) || 50) });
      const m = /^\/jobs\/([^/]+)(?:\/(output|cancel))?$/.exec(p);
      if (m) {
        if (!JOB_ID.test(m[1])) return err(res, 400, 'bad_job_id', 'Bad job id.');
        if (!m[2] && req.method === 'GET') { const j = manager.get(m[1]); return j ? send(res, 200, { ok: true, job: j }) : err(res, 404, 'not_found', 'No such job.'); }
        if (m[2] === 'output' && req.method === 'GET') {
          const o = manager.output(m[1], url.searchParams.get('stream') || 'stdout', Number(url.searchParams.get('offset')) || 0, Number(url.searchParams.get('limit')) || 65_536);
          return o ? send(res, 200, { ok: true, ...o }) : err(res, 404, 'not_found', 'No such job or stream.');
        }
        if (m[2] === 'cancel' && req.method === 'POST') { const r = manager.cancel(m[1]); return send(res, r.status, r.body); }
        return err(res, 405, 'method_not_allowed', 'Wrong method.');
      }
      return err(res, 404, 'not_found', 'Not found.');
    } catch (e) {
      return err(res, 500, 'internal', redact(String(e && e.message ? e.message : e)).slice(0, 200));
    }
  };

  const server = http.createServer(handler);
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;
  return server;
}
