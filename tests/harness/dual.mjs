// Backend safety net: run every request on the OLD worker (the one the test talks to) and on a NEW worker, side by side.
// Set DUAL_WORKER=<new bundle> (and DUAL_LOG=<file>) for the test servers (local-server/server.mjs, audit/server-clock.mjs).
// Per request, one at a time: the new worker gets a fresh copy of the old worker's database (so direct test writes are included),
// both run with the SAME clock (fixed start + 1 ms per Date call) and the SAME random numbers (Math.random, crypto.randomUUID,
// crypto.getRandomValues, seeded per request); then the status, the body bytes and every table of both databases are compared.
// The test always gets the OLD response. Differences are written to DUAL_LOG (one JSON line each); a summary line at exit.
import fs from 'node:fs'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite'; import { pathToFileURL } from 'node:url';

export async function dual({ worker, env, sq, makeDB, dbFile, prep, runFile, oldRaw }) {
  const LOG = process.env.DUAL_LOG; const log = o => { if (LOG) fs.appendFileSync(LOG, JSON.stringify(o) + '\n'); };
  let newRaw = fs.readFileSync(process.env.DUAL_WORKER, 'utf8');
  // some tests edit the bundle text before starting the server (e.g. t-m20 puts its own test passwords in): make the same line
  // edits in the new bundle, so both sides run the test's setup. DUAL_ORIG = the unedited old bundle.
  const orig = process.env.DUAL_ORIG && fs.existsSync(process.env.DUAL_ORIG) ? fs.readFileSync(process.env.DUAL_ORIG, 'utf8') : null;
  if (orig && oldRaw && orig !== oldRaw) { const A = orig.split('\n'), B = oldRaw.split('\n'), N = newRaw.split('\n');
    if (A.length !== B.length) log({ warning: 'test changed the number of bundle lines; edits not mirrored' });
    else for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { const j = N.indexOf(A[i]); if (j >= 0) N[j] = B[i]; else log({ warning: `test edit of bundle line ${i + 1} not found in the new bundle` }) }
    newRaw = N.join('\n'); log({ mirrored: true }); }
  const newSrc = prep(newRaw);
  fs.writeFileSync(runFile, newSrc, { mode: 0o600 });
  const worker2 = (await import(pathToFileURL(runFile).href + '?dual=' + Date.now())).default;
  const dualFile = dbFile + '.dual'; let sq2 = null, env2 = null;
  const RD = globalThis.Date, mathRandom = Math.random, WC = globalThis.crypto;   // the worker uses the global Web Crypto object
  const setC = (k, v) => Object.defineProperty(WC, k, { value: v, configurable: true, writable: true }), unsetC = k => { delete WC[k] };
  let n = 0, diffs = 0, queue = Promise.resolve();
  // deterministic environment for one run
  const enter = (T, seed) => {
    let t = T; const base = RD;
    globalThis.Date = class extends base { constructor(...a) { if (a.length === 0) super(t++); else super(...a) } static now() { return t++ } };
    let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    Math.random = rnd;
    setC('randomUUID', () => { const b = new Uint8Array(16); for (let i = 0; i < 16; i++) b[i] = Math.floor(rnd() * 256); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map(x => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; });
    setC('getRandomValues', a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < u.length; i++) u[i] = Math.floor(rnd() * 256); return a; });
  };
  // DUAL_STRIP=who1: compare with the recorder fields of work item who1 taken out (columns wrec/wupd, JSON keys wrec/we/wupd/wk; events' «who»
  // back to its old text in who0, the change log's new «who» dropped) — everything else must stay byte-identical
  const STRIP = process.env.DUAL_STRIP === 'who1';
  const nz = v => { if (typeof v === 'string') { const t = v.trim(); if ((t[0] === '{' || t[0] === '[') && /"(wrec|we|wupd|wk|who0)"/.test(t)) { try { return JSON.stringify(nz(JSON.parse(t))) } catch { } } return v }
    if (Array.isArray(v)) return v.map(nz); if (!v || typeof v !== 'object') return v; const o = {};
    for (const k of Object.keys(v)) { if (k === 'wrec' || k === 'wupd' || k === 'we' || k === 'wk' || k === 'who0') continue; if (k === 'who' && 'wk' in v && !('who0' in v)) continue; o[k] = nz(k === 'who' && 'who0' in v ? v.who0 : v[k]) } return o };
  const nzBody = b => { if (!STRIP) return b; const t = b.toString(); try { return Buffer.from(JSON.stringify(nz(JSON.parse(t)))) } catch { return b } };
  const leave = () => { globalThis.Date = RD; Math.random = mathRandom; unsetC('randomUUID'); unsetC('getRandomValues'); };
  const dump = db => { const out = {}; for (const { name } of db.prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name").all())
    out[name] = JSON.stringify(STRIP ? nz(db.prepare(`select * from "${name}" order by rowid`).all()) : db.prepare(`select * from "${name}" order by rowid`).all()); return out; };
  const KN = new Map();
  const fresh = () => {   // the new worker's database = the old worker's database right now
    try { sq.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch { }
    if (sq2) { try { for (const t of sq2.prepare("select name, sql from sqlite_master where type='table' and name not like 'sqlite_%'").all()) KN.set(t.name, { sql: t.sql, cols: sq2.prepare('pragma table_info("' + t.name + '")').all() }) } catch { } try { sq2.close() } catch { } }
    for (const f of [dualFile, dualFile + '-wal', dualFile + '-shm']) try { fs.rmSync(f) } catch { }
    if (fs.existsSync(dbFile)) fs.copyFileSync(dbFile, dualFile);
    sq2 = new DatabaseSync(dualFile); sq2.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'); for (const [t, d] of KN) { try { const c = sq2.prepare('pragma table_info("' + t + '")').all(); if (!c.length) sq2.exec(d.sql); else for (const x of d.cols) if (!c.some(y => y.name === x.name)) sq2.exec('ALTER TABLE "' + t + '" ADD COLUMN "' + x.name + '" ' + x.type + (x.dflt_value != null ? ' DEFAULT ' + x.dflt_value : '')) } catch { } }; env2 = { ...env, DB: makeDB(sq2) };
  };
  const run = async (w, e, req, T, seed) => { const wait = []; enter(T, seed);
    try { const r = await w.fetch(req, e, { waitUntil(p) { wait.push(p) }, passThroughOnException() { } }); const body = Buffer.from(await r.arrayBuffer()); await Promise.allSettled(wait);
      const hd = {}; r.headers.forEach((v, k2) => { hd[k2] = v }); return { status: r.status, type: r.headers.get('content-type') || '', headers: hd, body }; }
    catch (err) { return { status: 'throw', type: '', headers: {}, body: Buffer.from(String(err && err.stack || err)) }; }
    finally { leave(); } };
  const fetch = (request) => { const job = queue.then(async () => {
    const k = ++n, T = RD.now(), seed = 0x9E3779B9 ^ k, raw = request.method === 'GET' || request.method === 'HEAD' ? null : Buffer.from(await request.arrayBuffer());
    const mk = () => new Request(request.url, { method: request.method, headers: request.headers, body: raw });
    fresh();
    const a = await run(worker, env, mk(), T, seed), ce=console.error;const EL=[];console.error=(...x)=>{EL.push(x.map(v=>String(v&&v.stack||v)).join(' ').slice(0,700))};const b = await run(worker2, env2, mk(), T, seed);console.error=ce;
    let action = ''; try { action = raw ? JSON.parse(raw.toString('utf8')).action || '' : request.method + ' ' + new URL(request.url).pathname } catch { }
    const D = [];
    if (a.status !== b.status) D.push('status ' + a.status + ' → ' + b.status);
    if (a.type !== b.type) D.push('content-type');
    if (STRIP) { a.body0 = a.body; a.body = nzBody(a.body); b.body = nzBody(b.body); }
    if (!a.body.equals(b.body)) { let i = 0; while (i < a.body.length && a.body[i] === b.body[i]) i++; D.push(`body differs at ${i}: old «${a.body.slice(Math.max(0, i - 80), i + 120).toString()}» new «${b.body.slice(Math.max(0, i - 80), i + 120).toString()}»`); }
    const da = dump(sq), db = dump(sq2); for (const t of new Set([...Object.keys(da), ...Object.keys(db)])) if (da[t] !== db[t]) { let det = ''; try { const ra = JSON.parse(da[t] || '[]'), rb = JSON.parse(db[t] || '[]'); const i = ra.findIndex((r, k) => JSON.stringify(r) !== JSON.stringify(rb[k])); const k = i < 0 ? ra.length : i; det = ` (${ra.length} vs ${rb.length} rows; row ${k}: old ${JSON.stringify(ra[k]).slice(0, 400)} new ${JSON.stringify(rb[k]).slice(0, 400)})` } catch { } D.push('table ' + t + (da[t] === undefined ? ' only new' : db[t] === undefined ? ' only old' : ' rows differ') + det); }
    // "time only": the same rows / body once timestamps are masked (the new code read the clock a different number of times)
    const mask = x => x.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, "<ts>").replace(/\b1\d{12}\b/g, "<ms>");
    let timeOnly = D.length > 0 && a.status === b.status && a.type === b.type && mask(a.body.toString()) === mask(b.body.toString());
    if (timeOnly) for (const t of new Set([...Object.keys(da), ...Object.keys(db)])) if (mask(da[t] || "") !== mask(db[t] || "")) { timeOnly = false; break; }
    if (D.length) { diffs++; const sem = String(action).startsWith('GET ') ? [] : semantic(a, b, da, db); log({ k, action, timeOnly, sem, errlog: EL.length ? EL.slice(0,3) : undefined, status: [a.status, b.status], err: /"ok":false/.test(b.body.slice(0, 40).toString()) && !/"ok":false/.test(a.body.slice(0, 40).toString()) ? b.body.slice(0, 300).toString() : undefined, req: raw ? raw.toString('utf8').slice(0, 300) : '' }); }
    if (countFile) fs.writeFileSync(countFile, JSON.stringify({ requests: n, withDifferences: diffs }));
    if (a.status === 'throw') throw new Error(a.body.toString());
    return new Response(a.body0 || a.body, { status: a.status, headers: a.headers });
  }); queue = job.catch(() => { }); return job; };
  const P0=v=>{if(typeof v==='string'){const t=v.trim();if((t[0]==='{'||t[0]==='[')&&t.length>1)try{return P0(JSON.parse(t))}catch{}
      return v.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-[a-z0-9]{6,9}\b)?/g,'#').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g,'T').replace(/\b1\d{12}\b/g,'M')}
    if(typeof v==='number')return v>1.6e12&&v<2e12?'M':v;if(Array.isArray(v))return v.map(P0);if(!v||typeof v!=='object')return v;const o={};let i=0;for(const k of Object.keys(v)){const q=/^[0-9a-f-]{36}$/.test(k)?k:k;o[q]=P0(v[k])}return o};
  const short=v=>{const t=JSON.stringify(v===undefined?null:v);return t.length>220?t.slice(0,220)+'…':t};
  const cmpD=(p,a,b,out)=>{if(a===b)return;const oa=a&&typeof a==='object',ob=b&&typeof b==='object';
    if(oa&&ob&&Array.isArray(a)===Array.isArray(b)){if(Array.isArray(a)){const sa=a.map(x=>JSON.stringify(x)),sb=b.map(x=>JSON.stringify(x));let i=0;while(i<sa.length&&i<sb.length&&sa[i]===sb[i])i++;let e=0;while(e<sa.length-i&&e<sb.length-i&&sa[sa.length-1-e]===sb[sb.length-1-e])e++;const A=a.slice(i,a.length-e),B=b.slice(i,b.length-e);
        const m=Math.min(A.length,B.length);for(let j=0;j<m;j++)cmpD(p+'[]',A[j],B[j],out);for(const x of A.slice(m))out.push([p+'[] REMOVED',x]);for(const x of B.slice(m))out.push([p+'[] ADDED',undefined,x]);return}
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const q=p+'.'+(/^[0-9a-f-]{36}$/.test(k)?'#':k);if(!(k in a)){if(b[k]!==null)out.push([q+' NEW',undefined,b[k]])}else if(!(k in b))out.push([q+' GONE',a[k]]);else cmpD(q,a[k],b[k],out)}return}
    out.push([p,a,b])};
  const semantic=(a,b,da,db)=>{const o=[];if(!a.body.equals(b.body)){let x=a.body.toString(),y=b.body.toString();if(/^\s*[{[]/.test(x)){cmpD('body',P0(x),P0(y),o)}else o.push(['body text',x.length,y.length])}
    for(const t of new Set([...Object.keys(da),...Object.keys(db)]))if(da[t]!==db[t]){try{cmpD('T:'+t,P0(JSON.parse(da[t]||'[]')),P0(JSON.parse(db[t]||'[]')),o)}catch(e){o.push(['T:'+t+' ERR',e.message])}}
    return o.slice(0,60).map(([p,x,y])=>[p,short(x),short(y)])};
  log({ start: true, pid: process.pid, worker: process.env.DUAL_WORKER });
  const countFile = LOG ? LOG + '.' + process.pid + '.count' : null;   // kept current per request (Windows kills the server without exit handlers)
  process.on('exit', () => log({ summary: true, requests: n, withDifferences: diffs }));
  console.log('dual: new worker', process.env.DUAL_WORKER);
  return { fetch };
}
