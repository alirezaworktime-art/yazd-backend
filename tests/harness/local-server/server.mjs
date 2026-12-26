// implant-plan on Node.js: runs the Cloudflare Worker code unchanged, with a D1-compatible layer over node:sqlite
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';


/* the last day read stays while the clock file is being written again (as in audit/server-clock.mjs) */
{ let last = 0; const RD = Date, OFF = () => { try { const t = fs.readFileSync(process.env.CLOCK, 'utf8').trim(); if (t !== '') last = Number(t) || 0 } catch { } return last };
  globalThis.Date = class extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + OFF() * 864e5); else super(...a) } static now() { return RD.now() + OFF() * 864e5 } }; }
const APP = process.env.APP_DIR || '/opt/implant/app';
const DBF = process.env.DB_FILE || '/opt/implant/data/implant.db';
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';

/* ---------- D1 compatibility ---------- */
const sq = new DatabaseSync(DBF);
sq.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;');
function makeDB(sq) {
const norm = v => v === undefined ? null : (typeof v === 'boolean' ? (v ? 1 : 0) : (v instanceof ArrayBuffer ? new Uint8Array(v) : v));
const cache = new Map();
const stmt = sql => { let s = cache.get(sql); if (!s) { s = sq.prepare(sql); if (cache.size > 500) cache.clear(); cache.set(sql, s); } return s; };
const isRead = sql => /^\s*(select|with|pragma)\b/i.test(sql);
class Stmt {
  constructor(sql, args = []) { this.sql = sql; this.args = args; }
  bind(...a) { return new Stmt(this.sql, a.map(norm)); }
  _all() { const r = stmt(this.sql).all(...this.args); return { results: r.map(o => ({ ...o })), success: true, meta: { changes: 0 } }; }
  _run() {
    if (isRead(this.sql) || /\breturning\b/i.test(this.sql)) return this._all();
    const r = stmt(this.sql).run(...this.args);
    return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async all() { return this._all(); }
  async run() { return this._run(); }
  async first(col) { const r = stmt(this.sql).get(...this.args); if (!r) return null; return col ? (col in r ? r[col] : null) : { ...r }; }
  async raw() { return stmt(this.sql).all(...this.args).map(o => Object.values(o)); }
}
const DB = {
  prepare: sql => new Stmt(sql),
  async batch(list) {
    sq.exec('BEGIN IMMEDIATE');
    try { const out = list.map(s => s._run()); sq.exec('COMMIT'); return out; }
    catch (e) { try { sq.exec('ROLLBACK'); } catch {} throw e; }
  },
  async exec(sql) { sq.exec(sql); return { count: 1, duration: 0 }; },
};
return DB; }
const DB = makeDB(sq);

/* ---------- load the worker ---------- */
function prep(src) {
const KEY = (process.env.IMPORT_KEY || '').replace(/[^A-Za-z0-9_-]/g, '');
if (KEY) src = src.replace("const IMPORT_KEY='';", `const IMPORT_KEY='${KEY}';`);
const BH = (process.env.BACKUP_HASH || '').replace(/[^0-9a-f]/g, '');
if (BH && !/const BACKUP_HASH\s*=/.test(src)) src = `const BACKUP_HASH='${BH}';\n` + src;
// Iran server: no Google Apps Script from the browser (blocked in Iran without VPN); patient summary goes to Google Sheet nightly from the server
{
  const lines = src.split('\n'); const i = lines.findIndex(l => l.startsWith('const ASSETS='));
  if (i >= 0) {
    const before = lines[i];
    lines[i] = lines[i].split('GAS_URL=API_URL_DEFAULT').join("GAS_URL=''")
      .split("&&o.kind==='confirm'&&o.payload.pdf)").join("&&o.kind==='confirm'&&o.payload.pdf&&GAS_URL)")
      .split("if(FIRESTORE_ENABLED||HAS_SERVER)api('gasSettings'").join("if(GAS_URL&&(FIRESTORE_ENABLED||HAS_SERVER))api('gasSettings'")
      .split("if(FS_ON||CF_ON)api('gasSettings'").join("if(GAS_URL&&(FS_ON||CF_ON))api('gasSettings'"); // pages built before the rename
    console.log('site patch:', before === lines[i] ? 'NOT APPLIED' : 'applied');
    src = lines.join('\n');
  }
}
return src; }
const oldRaw = fs.readFileSync(path.join(APP, 'worker.js'), 'utf8'), src = prep(oldRaw);
const RUN = path.join(process.env.RUN_DIR || '/opt/implant/data', '.worker.run.mjs');
fs.writeFileSync(RUN, src, { mode: 0o600 });
let worker = (await import(pathToFileURL(RUN).href + '?t=' + Date.now())).default;
const env = { DB };
// backend safety net: DUAL_WORKER=<new bundle> runs every request on this worker AND the new one, side by side (../dual.mjs)
if (process.env.DUAL_WORKER) worker = await (await import(new URL('../dual.mjs', import.meta.url).href)).dual({ worker, env, sq, makeDB, dbFile: DBF, prep, runFile: RUN + '.dual.mjs', oldRaw });
console.log(`implant-plan: db=${DBF} import=${process.env.IMPORT_KEY ? 'ON' : 'off'} backup=${process.env.BACKUP_HASH ? 'on' : 'off'}`);

/* ---------- stt1: the page's voice-to-text files (/stt/<name>), read from APP/stt (put there by ops/iran-server/stt-install.sh) ---------- */
// static files only (the browser turns speech into text by itself; no voice ever reaches this server). Exact names, no sub-folders.
const STT = path.join(APP, 'stt'), STT_T = { '.js': 'application/javascript; charset=utf-8', '.gz': 'application/gzip' };
/* the 53 MB model: at most 12 downloads at once, 8 from one address (a clinic's devices share one); a stalled download is dropped after 60 s */
const sttN = new Map(); let sttAll = 0;
function sttFile(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const m = /^\/stt\/([a-z0-9][a-z0-9._-]{0,63})(?:\?.*)?$/.exec(req.url || ''); if (!m || m[1].includes('..') || m[1] === 'MANIFEST') return false;
  const f = path.join(STT, m[1]); let st; try { st = fs.lstatSync(f); } catch { return false; }
  if (!st.isFile()) return false;
  const hs = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Strict-Transport-Security': 'max-age=31536000' };
  if (req.method === 'HEAD') { res.writeHead(200, { ...hs, 'Content-Type': STT_T[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=31536000, immutable' }); res.end(); return true; }
  const peer = String(req.socket.remoteAddress || ''), local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  const ip = String((local && req.headers['x-real-ip']) || peer), n = sttN.get(ip) || 0;
  const big = st.size > 8 * 1048576;
  if (big && (sttAll >= 12 || n >= 8)) { res.writeHead(503, { ...hs, 'Retry-After': '20', 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' }); res.end('busy'); return true; }
  let done = !big; if (big) { sttAll++; sttN.set(ip, n + 1); }
  const free = () => { if (done) return; done = true; sttAll--; const k = (sttN.get(ip) || 1) - 1; if (k > 0) sttN.set(ip, k); else sttN.delete(ip); };
  res.writeHead(200, { ...hs, 'Content-Type': STT_T[path.extname(f)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Accel-Buffering': 'no' }); /* nginx streams it instead of keeping a copy on disk */
  res.setTimeout(60000, () => res.destroy());
  pipeline(fs.createReadStream(f), res, free); /* closes the file when the download ends or is cut */
  res.on('close', free); return true;
}

/* ---------- http ---------- */
const MAX = 25 * 1024 * 1024;
http.createServer(async (req, res) => {
  try {
    if (sttFile(req, res)) return;
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > MAX) { res.writeHead(413).end(); return; } chunks.push(c); }
    const h = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (k !== 'cf-connecting-ip') h.set(k, Array.isArray(v) ? v.join(', ') : v);
    const peer = String(req.socket.remoteAddress || ''), local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
    h.set('CF-Connecting-IP', String((local && req.headers['x-real-ip']) || peer));
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const url = `${proto}://${req.headers.host || 'localhost'}${req.url}`;
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
    if (process.env.API_TRACE && body && /Chrome/.test(req.headers["user-agent"] || "")) fs.appendFileSync(process.env.API_TRACE, body.toString("utf8").split("\n").join(" ") + "\n");   // fe-safety: page requests
    const r = await worker.fetch(new Request(url, { method: req.method, headers: h, body }), env, { waitUntil() {}, passThroughOnException() {} });
    const hd = {}; r.headers.forEach((v, k) => { hd[k] = v; });
    res.writeHead(r.status, hd);
    res.end(req.method === 'HEAD' || !r.body ? undefined : Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error(e); if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'server' }));
  }
}).listen(PORT, HOST, () => console.log(`listening ${HOST}:${PORT}`));

const stop = () => { try { sq.close(); } catch {} process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
