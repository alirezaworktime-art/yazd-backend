/* ---------- who1 (owner, 2026-12-10): every record carries the person who recorded it, taken only from the server session ----------
   «هرکی در هر مرحله‌ای که کاری انجام می‌ده یا ثبت می‌کنه به اسم خودش ثبت بشه.»
   - whoRec(req) = { n, u, r, k, c }: n = the personal account's name (k 'u', u = its id) or, for a shared role password, the role label
     (k 'r', u ''); r = the cartable; c = for a shared password only, the name the page said (e.g. the selected «پذیرنده») — shown as
     «اعلام‌شده», never trusted. Nothing of it is read from the request body (req._role / req._user are set by handle after the login;
     the same keys sent in the body are dropped first).
   - The existing who-fields (pays.by, tasks.by, sessions' by, events.user, audit.user, …) keep exactly their current meaning and values:
     several of them name the PERFORMER (doctor, surgeon, receiver) and feed the doctor share, the staff report and the Excel (sabt).
     The recorder goes into NEW columns only: wrec (JSON, on INSERT) and wupd (JSON, on UPDATE of a status), filled here centrally by
     rewriting the statements of the request (no amount, no other column and no old row is touched).
   - A page may not claim the server's own «خودکار» (automatic invoice / voucher) as its name. */
const WHO_INS = ['pays', 'refunds', 'exp', 'cash', 'appts', 'tasks', 'files', 'fx_note', 'labs', 'lab_pay', 'lab_inv', 'lab_fac', 'lab_ret', 'lab_file', 'inv_moves', 'inv_po', 'inv_cnt', 'inv_loan', 'inv_asset_log', 'inv_kitlog', 'fin_inv', 'fin_doc', 'fin_chqo', 'fin_payroll', 'xl_work', 'users', 'rxlog', 'wb', 'intake', 'plans', 'events', 'audit'];
const WHO_UPD = ['pays', 'refunds', 'tasks', 'appts', 'labs', 'fx_note', 'fin_chqo', 'inv_po', 'cash', 'users'];
const WHO_OK = {};
const WHO_AUTO = 'خودکار';
function whoRec(req) {
  const r = String((req && req._role) || ''), u = req && req._user;
  if (!r) return null;
  if (u && u.id) return { n: tcut(String(u.name || ''), 60), u: String(u.id), r, k: 'u' };
  const n = EV_RL[r] || r, c = req && typeof req._whoClaim === 'string' ? tcut(req._whoClaim.trim(), 60) : '';
  const w = { n, u: '', r, k: 'r' }; if (c && c !== n && c !== WHO_AUTO) w.c = c; return w;
}
function whoTxt(w) {
  if (typeof w === 'string') { try { w = JSON.parse(w); } catch (e) { return ''; } }
  if (!w || !w.n) return '';
  return w.k === 'u' ? w.n : w.n + ' (رمز مشترک)' + (w.c ? ' · اعلام‌شده: ' + w.c : '');
}
const whoLit = req => { const w = whoRec(req); return w ? "'" + JSON.stringify(w).replace(/\u0000/g, '').replace(/'/g, "''") + "'" : ''; };
/* never stamped: imports, restores, the patient's own public pages. Rows written by any other action carry the recorder (a «read» action
   that writes, e.g. a payroll or a discount, too). The JSON rows inside a plan / lab order are looked at only for logged actions. */
const whoNo = req => !req || typeof req.action !== 'string' || req.op === 'ptRest' || ['import', 'backup', 'patient', 'intakeGet', 'intakeSubmit'].includes(req.action);
const whoSkip0 = req => whoNo(req) || AUDIT_SKIP[req.action];
const whoSkip = req => whoNo(req) || !req._role;
/* which of plans / labs this request wrote (only those are looked at for JSON rows afterwards) */
const WHO_WT = /^\s*(?:UPDATE\s+(?:OR\s+\w+\s+)?|(?:INSERT|REPLACE)\b[^(]*?\bINTO\s+)["`]?(plans|labs)\b/i;
function whoMark(sql, req) { const m = typeof sql === 'string' && req && WHO_WT.exec(sql); if (m) (req._whoW = req._whoW || {})[m[1].toLowerCase()] = 1; }
/* VALUES ( … ) — the index right after its opening bracket, or -1 when it is not exactly one row */
function whoOneRow(sql, at) {
  let d = 0, q = false;
  for (let i = at; i < sql.length; i++) { const ch = sql[i];
    if (q) { if (ch === "'") q = false; continue; } if (ch === "'") { q = true; continue; }
    if (ch === '(') d++; else if (ch === ')') { d--; if (d === 0) return /^\s*,/.test(sql.slice(i + 1)) ? -1 : at + 1; } }
  return -1;
}
function whoSql(sql, req) {
  whoMark(sql, req); if (typeof sql !== 'string' || whoSkip(req)) return sql;
  let m = /^(\s*INSERT(?:\s+OR\s+\w+)?\s+INTO\s+)(\w+)(\s*\()([^)]*)(\)\s*VALUES\s*)\(/i.exec(sql);
  if (m) { const t = m[2].toLowerCase(); if (!WHO_OK[t] || !WHO_INS.includes(t) || /\bwrec\b/i.test(m[4])) return sql;
    const at = m[0].length - 1; if (whoOneRow(sql, at) < 0) return sql; const lit = whoLit(req); if (!lit) return sql;
    return m[1] + m[2] + m[3] + 'wrec, ' + m[4] + m[5] + '(' + lit + ', ' + sql.slice(at + 1); }
  m = /^(\s*INSERT(?:\s+OR\s+\w+)?\s+INTO\s+)(\w+)(\s*\()([^)]*)(\)\s*SELECT\s+)/i.exec(sql); /* INSERT … SELECT (one select, as the inventory moves) */
  if (m) { const t = m[2].toLowerCase(); if (!WHO_OK[t] || !WHO_INS.includes(t) || /\bwrec\b/i.test(m[4]) || /\b(UNION|DISTINCT|INTERSECT|EXCEPT)\b/i.test(sql)) return sql; const lit = whoLit(req); if (!lit) return sql;
    return m[1] + m[2] + m[3] + 'wrec, ' + m[4] + m[5] + lit + ', ' + sql.slice(m[0].length); }
  m = /^(\s*UPDATE\s+)(\w+)(\s+SET\s+)/i.exec(sql);
  if (m) { const t = m[2].toLowerCase(); if (WHO_OK[t] !== 2 || !WHO_UPD.includes(t) || /\bwupd\b/i.test(sql)) return sql; const lit = whoLit(req); if (!lit) return sql;
    return m[1] + m[2] + m[3] + 'wupd=' + lit + ', ' + sql.slice(m[0].length); }
  return sql;
}
/* the request's database: every statement is passed through whoSql; everything else is the same database */
function whoDb(db, req) {
  if (!db || db._who) return db;
  return new Proxy(db, { get(t, k) { if (k === '_who') return true;
    if (k === 'prepare') return sql => { const s2 = whoSql(sql, req); return s2 === sql ? t.prepare(sql) : whoSt(t.prepare(s2), () => t.prepare(sql)); };
    if (k === 'batch') return async list => { try { return await t.batch(list.map(s => s && s._whoIn ? s._whoIn : s)); }
      catch (e) { if (!whoErr(e)) throw e; whoReset(e); return t.batch(list.map(s => s && s._whoFb ? s._whoFb() : s)); } };
    const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
}
/* never let the recorder break a write: if the database lost the new columns under a running server (a restore, a rebuilt table), the
   statement fails with «no such column wrec» before writing anything — forget what is known about the columns (the next request adds them
   again) and run the statement exactly as it was written, without the recorder. A batch is one transaction, so it is retried whole. */
const whoErr = e => /\bw(rec|upd)\b/.test(String(e && e.message || e));
function whoReset(e) { for (const k of Object.keys(WHO_OK)) delete WHO_OK[k]; console.error('who1 columns missing; reset', e && e.message); }
function whoSt(inner, fb) { const o = { _whoIn: inner, _whoFb: fb, bind: (...a) => whoSt(inner.bind(...a), () => fb().bind(...a)) };
  for (const m of ['run', 'all', 'first', 'raw']) o[m] = async (...x) => { try { return await inner[m](...x); } catch (e) { if (!whoErr(e)) throw e; whoReset(e); return fb()[m](...x); } };
  return o; }
/* the two new columns: additive, idempotent; a table that does not exist yet is looked at again on the next request */
async function whoInit(db) {
  for (const t of WHO_INS) { if (WHO_OK[t] === 2 || (WHO_OK[t] === 1 && !WHO_UPD.includes(t))) continue;
    try { const cols = (await db.prepare(`PRAGMA table_info(${t})`).all()).results.map(c => c.name); if (!cols.length) continue;
      if (!cols.includes('wrec')) await db.prepare(`ALTER TABLE ${t} ADD COLUMN wrec TEXT`).run();
      if (WHO_UPD.includes(t) && !cols.includes('wupd')) await db.prepare(`ALTER TABLE ${t} ADD COLUMN wupd TEXT`).run();
      WHO_OK[t] = WHO_UPD.includes(t) ? 2 : 1; } catch (e) { console.error('who1 init', t, e && e.message); } }
}
/* recorder of the rows inside the plan's JSON (surgery sessions, prosthesis log / sessions / failures) and of a lab order's log:
   a row added by this request gets wrec = the recorder; a row this request changed gets we = the person who changed it; rows that were there
   keep their wrec / we exactly (a page cannot set or alter them). Written only if the row is still exactly as this request left it. */
const WHO_ARR = { surg: ['sessions'], pros: ['log', 'sess', 'fails'] }, WHO_OBJ = { surg: ['dis'], pros: ['hold'] };
const whoStrip = e => { if (!e || typeof e !== 'object') return JSON.stringify(e); const c = Object.assign({}, e); delete c.wrec; delete c.we; return JSON.stringify(c); };
const whoJ = x => JSON.stringify(x === undefined ? null : x);
const whoKey = e => { if (e.id != null && e.id !== '') return 'id:' + e.id; const t = e.at || e.savedAt || ''; return t ? 't:' + t + '|' + (e.k || e.n || e.st || e.aid || e.tooth || '') : ''; };
/* rows are matched by content first (the same row), then by identity (id, or time + kind: the same row, changed), never by position:
   logs are trimmed from the front and sessions re-sorted by other code. A row with no match is new: it gets this request's recorder —
   unless it already carries one that is neither in this request's body (a page cannot bring its own) nor copied from an existing row,
   i.e. one a request running at the same time stamped. */
function whoArr(A0, A1, w, bodyW) {
  if (!Array.isArray(A1)) return false; const B = (Array.isArray(A0) ? A0 : []).map(o => o && typeof o === 'object' && !Array.isArray(o) ? o : null);
  const used = new Set(), byC = new Map(), old = new Set(); let ch = false;
  B.forEach((o, j) => { if (!o) return; const k = whoStrip(o); if (!byC.has(k)) byC.set(k, []); byC.get(k).push(j); if (o.wrec) old.add(whoJ(o.wrec)); });
  const own = v => v && typeof v === 'object' && v.n && !(bodyW && bodyW.has(whoJ(v))) && !old.has(whoJ(v));
  A1.forEach(e => { if (!e || typeof e !== 'object' || Array.isArray(e)) return;
    let j = (byC.get(whoStrip(e)) || []).find(x => !used.has(x)), changed = false;
    if (j === undefined) { const k = whoKey(e); if (k) { j = B.findIndex((o, x) => o && !used.has(x) && whoKey(o) === k); if (j < 0) j = undefined; else changed = true; } }
    let wr, we;
    if (j !== undefined) { used.add(j); const o = B[j]; wr = o.wrec; we = changed ? w : o.we; }
    else { wr = own(e.wrec) ? e.wrec : w; we = own(e.we) ? e.we : undefined; }
    if (whoJ(e.wrec) !== whoJ(wr)) { if (wr === undefined) delete e.wrec; else e.wrec = wr; ch = true; }
    if (whoJ(e.we) !== whoJ(we)) { if (we === undefined) delete e.we; else e.we = we; ch = true; } });
  return ch;
}
/* every wrec / we object the page sent (any depth): never trusted as a stamp */
function whoBodyW(req) { const S = new Set(); let n = 0; const walk = (v, d) => { if (!v || typeof v !== 'object' || d > 8 || ++n > 20000) return;
  if (Array.isArray(v)) { v.forEach(x => walk(x, d + 1)); return; } for (const k of Object.keys(v)) { if ((k === 'wrec' || k === 'we') && v[k] && typeof v[k] === 'object') S.add(whoJ(v[k])); walk(v[k], d + 1); } };
  try { walk(req, 0); } catch (e) { } return S; }
const whoIds = req => [...new Set([req.id, req.plan, req.record && req.record.id, req.appt && req.appt.plan].filter(x => typeof x === 'string' && x && x.length <= 80))].slice(0, 3);
async function whoSnap(db, req) {
  if (whoSkip0(req) || !req.password) return null; const S = { p: {}, l: {} };
  for (const id of whoIds(req)) { const r = await db.prepare('SELECT surg, pros FROM plans WHERE id=?').bind(id).first(); if (r) S.p[id] = r; }
  const lids = [req.lid, req.action && /^lab/.test(req.action) ? req.id : ''].filter(x => typeof x === 'string' && x && x.length <= 80);
  for (const id of lids) { const r = await db.prepare('SELECT log, plan FROM labs WHERE id=?').bind(id).first(); if (r) { S.l[id] = r.log; if (r.plan && !S.p[r.plan]) { const p = await db.prepare('SELECT surg, pros FROM plans WHERE id=?').bind(r.plan).first(); if (p) S.p[r.plan] = p; } } }
  for (const id of Object.keys(S.p)) { const { results } = await db.prepare('SELECT id, log FROM labs WHERE plan=?').bind(id).all(); results.forEach(x => { if (!(x.id in S.l)) S.l[x.id] = x.log; }); }
  return S;
}
async function whoStamp(db, req, S) {
  const w = whoRec(req), W = req._whoW || {}; if (!S || !w) return;
  if (W.plans) for (const id of Object.keys(S.p)) { const r = await db.prepare('SELECT surg, pros FROM plans WHERE id=?').bind(id).first(); if (!r) continue;
    for (const col of ['surg', 'pros']) { if (!r[col] || r[col] === S.p[id][col]) continue; const b = parse(S.p[id][col], null) || {}, a = parse(r[col], null); if (!a || typeof a !== 'object') continue;
      let ch = false; for (const k of WHO_ARR[col]) if (whoArr(b[k], a[k], w, S.bw)) ch = true;
      for (const k of WHO_OBJ[col]) if (a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) && whoArr(b[k] && typeof b[k] === 'object' ? [b[k]] : [], [a[k]], w, S.bw)) ch = true;
      if (ch) await db.prepare(`UPDATE plans SET ${col}=? WHERE id=? AND ${col}=?`).bind(JSON.stringify(a), id, r[col]).run(); } }
  if (!W.labs) return;
  const lab = await db.prepare(`SELECT id, log FROM labs WHERE plan IN (${Object.keys(S.p).map(() => '?').join(',') || "''"}) OR id IN (${Object.keys(S.l).map(() => '?').join(',') || "''"})`).bind(...Object.keys(S.p), ...Object.keys(S.l)).all();
  for (const x of lab.results) { if (!x.log || x.log === S.l[x.id]) continue; const a = parse(x.log, null); if (!Array.isArray(a)) continue;
    if (whoArr(parse(S.l[x.id], []), a, w, S.bw)) await db.prepare('UPDATE labs SET log=? WHERE id=? AND log=?').bind(JSON.stringify(a), x.id, x.log).run(); }
}
/* outermost layer of handle: drop session keys sent in the body, refuse «خودکار» from the page, keep the page's own name as a claim */
{ const _hw = handle; handle = async function (req, env) {
  if (req && typeof req === 'object') { delete req._role; delete req._user; delete req._whoClaim;
    for (const o of [req, req.pay, req.order, req.appt]) if (o && typeof o === 'object' && typeof o.by === 'string' && o.by.trim() === WHO_AUTO) o.by = '';
    if (typeof req.by === 'string') req._whoClaim = req.by; }
  if (!env || !env.DB) return _hw.apply(this, arguments);
  try { await init(env.DB); await whoInit(env.DB); } catch (e) { console.error('who1', e && e.message); }
  let S = null; try { S = await whoSnap(env.DB, req); if (S) S.bw = whoBodyW(req); } catch (e) { console.error('who1 snap', e && e.message); }
  const out = await _hw.call(this, req, Object.assign({}, env, { DB: whoDb(env.DB, req) }));
  if (S && out && out.ok !== false && req._role) { try { await whoStamp(env.DB, req, S); } catch (e) { console.error('who1 stamp', e && e.message); } }
  return out; }; }
/* m42d (same-day session edit) compares snapshots of the plan and its rows: compare them without the recorder (stamped after its
   snapshot); the edit's own request then gives the rows their recorders back (matched by content) */
function whoNoRec(v) { if (typeof v === 'string') { const t = v.trim(); if ((t[0] === '{' || t[0] === '[') && /"(wrec|we|wupd)"/.test(t)) { try { return JSON.stringify(whoNoRec(JSON.parse(t))); } catch (e) { } } return v; }
  if (Array.isArray(v)) return v.map(whoNoRec); if (!v || typeof v !== 'object') return v; const o = {};
  for (const k of Object.keys(v)) if (k !== 'wrec' && k !== 'we' && k !== 'wupd') o[k] = whoNoRec(v[k]); return o; }
{ const _ms = m42dSnap; m42dSnap = async function () { const S = await _ms.apply(this, arguments); if (!S) return S;
  try { if (S.plan) { S.plan = Object.assign({}, S.plan); for (const c of ['surg', 'pros']) if (typeof S.plan[c] === 'string') S.plan[c] = whoNoRec(S.plan[c]); }
    for (const t of Object.keys(S)) if (t !== 'plan' && t !== 'moves' && Array.isArray(S[t])) S[t] = S[t].map(r => r && typeof r === 'object' ? whoNoRec(r) : r); } catch (e) { console.error('who1 m42d', e && e.message); }
  return S; }; }
/* the change log and the patient history are written after handle, with the same stamp */
{ const _alw = auditLog; auditLog = function (db, req, out) { return _alw.call(this, whoDb(db, req), req, out); }; }
{ const _evw = evLog; evLog = function (db, req, out) { return _evw.call(this, whoDb(db, req), req, out); }; }
{ const _f5w = fx5After; fx5After = function (out, req, env, b) { return _f5w.call(this, out, req, env && env.DB ? Object.assign({}, env, { DB: whoDb(env.DB, req) }) : env, b); }; }
/* the patient history shows the recorder (old rows: as before) */
{ const _evs = events; events = async function (db, req, role) { const r = await _evs.apply(this, arguments);
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const ids = r.items.map(e => e.id), M = {};
    for (let i = 0; i < ids.length; i += 200) { const part = ids.slice(i, i + 200); (await db.prepare(`SELECT id, wrec FROM events WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach(x => { M[x.id] = x.wrec; }); }
    r.items.forEach(e => { const t = whoTxt(M[e.id]); if (t) { e.who0 = e.who; e.who = t; e.wk = (parse(M[e.id], {}) || {}).k || ''; } }); } } catch (e) { console.error('who1 events', e && e.message); }
  return r; }; }
/* the manager's change log: the recorder's text next to the old user column (filters keep using «user») */
{ const _aul = auditList; auditList = async function (db, req) { const r = await _aul.apply(this, arguments);
  try { if (r && r.ok && Array.isArray(r.items)) r.items.forEach(a => { const t = whoTxt(a.wrec); if (t) { a.who = t; a.wk = (parse(a.wrec, {}) || {}).k || ''; } }); } catch (e) { }
  return r; }; }
/* the patient file: the recorder of its tasks and files (pays, appts and labs already come whole) */
{ const _gw = get; get = async function (db, id, role) { const r = await _gw.apply(this, arguments);
  try { const d = r && r.ok !== false ? r : null; for (const [k, t] of [['tasks', 'tasks'], ['files', 'files'], ['notes', 'fx_note']]) { const L = d && Array.isArray(d[k]) ? d[k] : null; if (!L || !L.length) continue;
    const ids = L.map(x => x && x.id).filter(Boolean).slice(0, 400); if (!ids.length) continue;
    const M = {}; (await db.prepare(`SELECT id, wrec${t === 'files' ? '' : ', wupd'} FROM ${t} WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results.forEach(x => { M[x.id] = x; });
    L.forEach(x => { const m = x && M[x.id]; if (m) { if (m.wrec) x.wrec = m.wrec; if (m.wupd) x.wupd = m.wupd; } }); } } catch (e) { console.error('who1 get', e && e.message); }
  return r; }; }
/* nt3 + who1: the notes list of the file (fxNote op list) carries the recorder too; the author (nt3: the personal account's name) stays as it is */
{ const _fw = fxNote; fxNote = async function (db) { const r = await _fw.apply(this, arguments);
  try { const L = r && r.ok !== false && Array.isArray(r.notes) ? r.notes : null; const ids = L ? L.map(x => x && x.id).filter(Boolean).slice(0, 400) : [];
    if (ids.length) { const M = {}; (await db.prepare(`SELECT id, wrec, wupd FROM fx_note WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results.forEach(x => { M[x.id] = x; });
      L.forEach(x => { const m = x && M[x.id]; if (m) { if (m.wrec) x.wrec = m.wrec; if (m.wupd) x.wupd = m.wupd; } }); } } catch (e) { console.error('who1 notes', e && e.message); }
  return r; }; }
