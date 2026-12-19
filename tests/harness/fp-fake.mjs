// sig1: fake fingerprint helper for page tests on any OS — the same contract, JSON bytes and headers as
// yazd-frontend/tools/fp-helper/fp-helper.ps1 (checked by tests/devices/fingerprint-helper/fingerprint-helper.test.mjs against the real helper in -Mock mode).
//   import { startFpFake } from '../../harness/fp-fake.mjs';
//   const fp = await startFpFake({ port: 0, device: true, delay: 300, fail: null });   // fp.url, fp.port, fp.captures, fp.set({...}), await fp.close()
//   options: device (false: /status device false, /capture nodevice), delay (ms before a capture answers), fail ('nodevice'|'nodll'|'timeout'|'busy'|'error':
//   /capture answers that code; 'nodevice'/'nodll' also make /status device false), model ('mock'), origins (allow-list, same patterns as config.json),
//   png / w / h (a custom image instead of the synthetic one), mock (default true: like the helper's -Mock, answers only http://localhost /
//   http://127.0.0.1 pages or no Origin; the clinic sites get /status device false + MockLocal and /capture {"ok":false,"code":"error"}). fp.captures counts captures that started (a refused origin never counts).
//   POST /cancel ends a running capture at once with code "cancel" ({"ok":true,"cancelled":true|false}); fp.cancels counts /cancel calls,
//   fp.cancelled the captures that ended with "cancel", fp.requests every request that reached the fake (also refused ones), fp.log the paths.
//   Bodies of /capture and /cancel: empty or a JSON object whose optional "timeout" is a finite number >= 0 (else 400); more than one Origin
//   header → 403; the whole request must arrive within 5 s (like the helper).
//   statusDelay (ms) / statusDelayCount (default all): the first statusDelayCount answers of /status wait statusDelay ms first, like Chrome holding
//   the first request on its one-time «اجازه» (Local Network Access) prompt while the clerk reads it; fp.statusDelayed counts them.
//   CLI: node tests/harness/fp-fake.mjs [--port 17917] [--device off] [--delay 300] [--fail timeout]
import http from 'node:http'; import zlib from 'node:zlib'; import url from 'node:url';

export const MSG = {
  NoDevice: 'اسکنر اثر انگشت وصل نیست یا برنامه‌ی دیگری از آن استفاده می‌کند.',
  NoDll: 'درایور اسکنر (ftrScanAPI.dll) پیدا نشد. درایور Futronic را نصب کنید.',
  Timeout: 'انگشت روی اسکنر گذاشته نشد. دوباره امتحان کنید.',
  Busy: 'اسکنر مشغول گرفتن اثر انگشت دیگری است.',
  Error: 'خطا در برنامه‌ی اسکنر. دوباره امتحان کنید.',
  Forbidden: 'این سایت اجازه‌ی استفاده از اسکنر را ندارد.',
  BadRequest: 'درخواست نامعتبر است.',
  NotFound: 'آدرس نامعتبر است.',
  BadMethod: 'روش درخواست نامعتبر است.',
  TooBig: 'درخواست خیلی بزرگ است.',
  Cancel: 'گرفتن اثر انگشت لغو شد.',
  Incompat: 'این اسکنر با درایور نصب‌شده سازگار نیست؛ درایور Futronic را به‌روز کنید.',
  MockLocal: 'برنامه‌ی اسکنر در حالت آزمایشی (Mock) باز است و برای بیمار اثر انگشت نمی‌گیرد. آن را ببندید و بدون Mock دوباره باز کنید.',
};
export const DEFAULT_ORIGINS = ['https://alavi.itpelc.ir', 'https://alavi-stage.itpelc.ir', 'https://roshantalab.impyar.ir', 'http://localhost:*', 'http://127.0.0.1:*'];

export const localOrigin = origin => /^http:\/\/(localhost|127[.]0[.]0[.]1)(:[0-9]{1,5})?$/.test(String(origin || '').trim().toLowerCase());
export function originAllowed(origin, list = DEFAULT_ORIGINS) {
  if (!origin) return false; const o = String(origin).trim().toLowerCase();
  return list.some(a0 => { const a = String(a0 || '').trim().toLowerCase().replace(/\/+$/, ''); if (!a) return false;
    if (a.endsWith(':*')) { const pre = a.slice(0, -2); return o === pre || (o.startsWith(pre + ':') && /^[0-9]{1,5}$/.test(o.slice(pre.length + 1))); }
    return o === a; });
}

// the same synthetic frame and rough quality as the helper's -Mock (320 x 480, 8-bit gray)
export function synth() {
  const w = 320, h = 480, g = new Uint8Array(w * h); let seed = 12345;
  const cx = 160, cy = 250, rx = 125, ry = 195;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; const noise = ((seed >>> 16) & 0xff) / 255 - 0.5;
    const dx = (x - cx) / rx, dy = (y - cy) / ry, e = dx * dx + dy * dy; let v = 245 + noise * 10;
    if (e < 1) { const r = Math.sqrt((x - cx) ** 2 + (y - cy + 30) ** 2 * 0.7), a = Math.atan2(y - cy, x - cx);
      const ridge = Math.cos(2 * Math.PI * r / 7.5 + 2.4 * Math.sin(2 * a) * Math.min(1, r / 70) + 3 * Math.sin(x / 55) * Math.sin(y / 70) + noise * 0.5);
      v = 245 - Math.min(1, (1 - e) * 4) * (110 + 100 * ridge) * 0.95; }
    g[y * w + x] = Math.max(0, Math.min(255, Math.round(v)));
  }
  return { g, w, h };
}
export function quality(g) {
  let sum = 0, sq = 0, dark = 0; for (const v of g) { sum += v; sq += v * v; if (v < 160) dark++; }
  const n = g.length; if (!n) return null; const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean)), cov = dark / n;
  return Math.max(0, Math.min(100, Math.round(100 * Math.min(1, sd / 55) * Math.min(1, cov / 0.35))));
}
export function pngGray(g, w, h) {
  const raw = Buffer.alloc((w + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; Buffer.from(g.buffer, g.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1); }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, 'ascii'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 0; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
let SYNTH = null;
const synthCapture = () => { if (!SYNTH) { const s = synth(); SYNTH = { png: 'data:image/png;base64,' + pngGray(s.g, s.w, s.h).toString('base64'), w: s.w, h: s.h, q: quality(s.g) }; } return SYNTH; };

const fail = (code, error) => JSON.stringify({ ok: false, code, error });
// the helper's body rule (Js.Body in fp-helper.ps1): empty, or a JSON object (at most 32 levels deep) whose optional "timeout" is a finite number >= 0
export function bodyOk(text) {
  const b = String(text || '').trim(); if (!b) return true; let v; try { v = JSON.parse(b); } catch { return false; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const deep = (x, d) => d > 32 || (x && typeof x === 'object' && Object.values(x).some(y => deep(y, d + 1))); if (deep(v, 0)) return false; /* like the helper: at most 32 levels */
  if (!Object.prototype.hasOwnProperty.call(v, 'timeout')) return true; const t = v.timeout; return typeof t === 'number' && Number.isFinite(t) && t >= 0;
}

export async function startFpFake(opts = {}) {
  const o = { port: 0, device: true, delay: 300, fail: null, model: 'mock', mock: true, origins: DEFAULT_ORIGINS, png: null, w: null, h: null, statusDelay: 0, statusDelayCount: Infinity, ...opts };
  let busy = false, cancelNow = null;
  const state = { captures: 0, cancels: 0, cancelled: 0, requests: 0, statusDelayed: 0, log: [] };
  const send = (res, code, json, extra = {}) => {
    const body = json == null ? Buffer.alloc(0) : Buffer.from(json, 'utf8');
    const h = { ...(json != null ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'close', ...extra };
    res.writeHead(code, h); res.end(body);
  };
  const statusJson = local => {
    if (o.mock && !local) return JSON.stringify({ ok: true, app: 'impyar-fp', v: 1, device: false, model: 'mock', error: MSG.MockLocal });
    const off = !o.device || o.fail === 'nodevice' || o.fail === 'nodll';
    return JSON.stringify(off ? { ok: true, app: 'impyar-fp', v: 1, device: false, model: '', error: o.fail === 'nodll' ? MSG.NoDll : MSG.NoDevice } : { ok: true, app: 'impyar-fp', v: 1, device: true, model: o.model });
  };
  const server = http.createServer({ requestTimeout: 5000, headersTimeout: 5000 }, (req, res) => {
    const chunks = []; let size = 0, big = false; state.requests++; state.log.push(req.method + ' ' + req.url);
    const cl = req.headers['content-length'];
    if (req.headers['transfer-encoding']) return send(res, 400, fail('error', MSG.BadRequest));
    if (cl !== undefined && (!/^[0-9]+$/.test(cl))) return send(res, 400, fail('error', MSG.BadRequest));
    if (cl !== undefined && Number(cl) > 65536) { big = true; return send(res, 413, fail('error', MSG.TooBig)); }
    req.on('data', d => { size += d.length; if (size <= 65536) chunks.push(d); });
    req.on('end', async () => {
      if (big) return;
      const host = String(req.headers.host || '').toLowerCase(), port = server.address().port;
      if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return send(res, 403, fail('error', MSG.Forbidden));
      const hasOrigin = req.headers.origin !== undefined, origin = String(req.headers.origin || '').trim();
      let nOrigin = 0; for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === 'origin') nOrigin++;
      if (nOrigin > 1) return send(res, 403, fail('error', MSG.Forbidden));
      if (hasOrigin && !originAllowed(origin, o.origins)) return send(res, 403, fail('error', MSG.Forbidden));
      const local = !hasOrigin || localOrigin(origin);
      const cors = hasOrigin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
      const path = req.url.split('?')[0];
      if (path !== '/status' && path !== '/capture' && path !== '/cancel') return send(res, 404, fail('error', MSG.NotFound), cors);
      if (req.method === 'OPTIONS') return send(res, 204, null, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600' });
      if (path === '/status') { if (req.method !== 'GET') return send(res, 405, fail('error', MSG.BadMethod), { ...cors, Allow: 'GET, OPTIONS' });
        if (o.statusDelay > 0 && state.statusDelayed < o.statusDelayCount) { state.statusDelayed++; await new Promise(r => setTimeout(r, o.statusDelay)); if (res.destroyed || res.writableEnded) return; }
        return send(res, 200, statusJson(local), cors); }
      if (req.method !== 'POST') return send(res, 405, fail('error', MSG.BadMethod), { ...cors, Allow: 'POST, OPTIONS' });
      if (!bodyOk(Buffer.concat(chunks).toString('utf8'))) return send(res, 400, fail('error', MSG.BadRequest), cors);
      if (path === '/cancel') { state.cancels++; const running = !!cancelNow; if (running) cancelNow(); return send(res, 200, JSON.stringify({ ok: true, cancelled: running }), cors); }
      if (o.mock && !local) return send(res, 200, fail('error', MSG.MockLocal), cors);
      if (busy || o.fail === 'busy') return send(res, 200, fail('busy', MSG.Busy), cors);
      busy = true; state.captures++;
      try {
        if (!o.device || o.fail === 'nodevice') return send(res, 200, fail('nodevice', MSG.NoDevice), cors);
        if (o.fail === 'nodll') return send(res, 200, fail('nodll', MSG.NoDll), cors);
        const cut = await new Promise(r => { const t = setTimeout(() => r(false), o.delay); cancelNow = () => { clearTimeout(t); r(true); }; });
        cancelNow = null; if (cut) { state.cancelled++; return send(res, 200, fail('cancel', MSG.Cancel), cors); }
        if (o.fail === 'timeout') return send(res, 200, fail('timeout', MSG.Timeout), cors);
        if (o.fail === 'error') return send(res, 200, fail('error', MSG.Error), cors);
        const c = o.png ? { png: o.png, w: o.w, h: o.h, q: null } : synthCapture();
        return send(res, 200, JSON.stringify({ ok: true, png: c.png, w: c.w, h: c.h, q: c.q }), cors);
      } finally { busy = false; cancelNow = null; }
    });
  });
  await new Promise((r, j) => { server.once('error', j); server.listen(o.port, '127.0.0.1', r); });
  const port = server.address().port;
  return {
    port, url: 'http://127.0.0.1:' + port, server,
    get captures() { return state.captures; }, get cancels() { return state.cancels; }, get cancelled() { return state.cancelled; }, get requests() { return state.requests; }, get statusDelayed() { return state.statusDelayed; }, get log() { return state.log; },
    set(n) { Object.assign(o, n); },
    close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

if (process.argv[1] && url.pathToFileURL(process.argv[1]).href === import.meta.url) {
  const a = process.argv.slice(2), get = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
  const fp = await startFpFake({ port: Number(get('port', 17917)), device: get('device', 'on') !== 'off', delay: Number(get('delay', 300)), fail: get('fail', null) });
  console.log('fp-fake listening on ' + fp.url);
}
