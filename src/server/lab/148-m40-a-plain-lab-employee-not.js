/* ---------- m40 (owner, 2026-11-17): a plain lab employee (not supervisor, not reception, not the shared password) reaches only the orders that were
   referred to him: a step assigned to him, started by him or finished by him. He sees the sheet, files and steps of those orders without the customer
   account and money; lists, search, reports, definitions-editing, ledger and settings answer «دسترسی ندارید». Checked here, not only hidden in the page. ---------- */
const m40Plain = me => !!(me && me.id && me.id !== 'shared' && !me.sup && !me.recep);
const M40_NO = { ok: false, error: 'این بخش برای حساب شما باز نیست. فقط کارهایی که به شما ارجاع شده در دسترس است.', m40: 1 };
const M40_NOT = { ok: false, error: 'این کار به شما ارجاع نشده است.', m40: 1 };
/* lab15 #2: a new work (not started) is open to a person with «پذیرش کار تازه» */
const L15_NEW = ['new', 'recv', 'redo'];
async function l15New(db, me, lid) { if (!me || !me.nw || !lid) return false; const l = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(lid)).first(); return !!(l && L15_NEW.includes(l.st)); }
async function m40Mine(db, me, lid) { if (!lid) return false; if (await l15New(db, me, lid)) return true;
  return !!(await db.prepare('SELECT 1 AS y FROM lab_step WHERE lab=? AND (asg=? OR acc_by=? OR done_by=?) LIMIT 1').bind(String(lid), me.id, me.id, me.id).first()); }
function m40Data(d) { if (!d || typeof d !== 'object') return d; const o = {}; for (const k of Object.keys(d)) if (!/^(acct|acctName|pay|price|cost|inv|fac|plist|disc)/.test(k)) o[k] = d[k]; return o; }
const m40Log = L => (Array.isArray(L) ? L : []).filter(e => !/تومان|مبلغ|قیمت|فاکتور|صورت.?حساب|تعرفه/.test(JSON.stringify(e)));
async function m40Me(db, req) { if (!req || req._role !== 'lab') return null; const me = await l2Me(db, req); return m40Plain(me) ? me : null; }
/* work list: only my open orders, without money */
{ const _h40 = handle; handle = async function (req, env) {
  if (req && typeof req === 'object') delete req._m40in;
  const r = await _h40.apply(this, arguments);
  try { if (req && req.action === 'labList' && r && r.ok && Array.isArray(r.items) && m40Plain(r.me)) { const id = r.me.id;
    r.items = r.items.filter(x => !['done', 'cancel'].includes(x.st) && ((r.me.nw && L15_NEW.includes(x.st)) || (x.steps || []).some(s => (s.st === 'pend' || s.st === 'acc') && (s.asg === id || s.acc_by === id)))).map(x => Object.assign({}, x, { data: m40Data(x.data), log: m40Log(x.log) })); r.m40 = 1; } }
  catch (e) { console.error('m40 list', e && e.message); if (req && req.action === 'labList' && r && m40Plain(r.me)) return { ok: false, error: 'فهرست کارها آماده نشد. دوباره تلاش کنید.' }; }
  return r; }; }
/* one order: checked in labOrder (lab/027) */
/* files of an order — labFile, layers in run order: m40 (here: a plain lab employee, only his orders) → up2 (prosthesis/106: scans of the patient file, lab='',
   ops begin without lid + pid / chunk / del of such a file / plist / attach) → lab8 (lab/087: file names keep the extension; «نظارت» events fileUp / fileDel) → lab2 (lab/027: files of a lab order, ops begin / chunk / get / del) */
async function labFile(db, req, role) {
  const op = String((req && req.op) || '');
  /* m40 */
  { const me40 = role === 'lab' ? await m40Me(db, req) : null;
    if (me40) { if (op === 'plist' || op === 'attach') return M40_NOT; /* scans of the clinic patient file are not a lab order's files */
      let lid = String(req.lid || '');
      /* a file action follows the file's own order: the order sent with it must be the same one */
      if (req.fid) { const f = await db.prepare('SELECT lab FROM lab_file WHERE id=?').bind(String(req.fid)).first(); if (f) { if (lid && lid !== String(f.lab || '')) return M40_NOT; lid = String(f.lab || ''); } }
      if (!(await m40Mine(db, me40, lid))) return M40_NOT; } }
  /* up2: patient-file scans */
  if (op === 'begin' && !req.lid && req.pid) {
    if (role === 'manager' || role === 'lab' || role === 'inventory') return { ok: false, error: 'اسکن پرونده را پذیرش، مشاور یا پزشک می‌گذارد.' };
    const o = await getRow(db, String(req.pid)); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
    const name = l8FName(req.name), size = Number(req.size) || 0, n = Number(req.n) || 0;
    if (!UP2_EXT.test(name)) return { ok: false, error: 'اینجا فقط فایل اسکن (STL، PLY، OBJ، ZIP، RAR، 7Z، DCM) گذاشته می‌شود.' };
    if (size <= 0 || size > L2_MAXF) return { ok: false, error: 'حجم فایل بیش از ۱۲۰ مگابایت است.' };
    if (n < 1 || n > 200) return { ok: false, error: 'درخواست نامعتبر' };
    const c = await db.prepare("SELECT COUNT(*) c FROM lab_file WHERE plan=? AND lab='' AND del=0").bind(o.id).first(); if (c && c.c >= 60) return { ok: false, error: 'این پرونده بیش از ۶۰ فایل اسکن دارد.' };
    const me = await l2Me(db, req), who = me.name || ROLE_LBL_S[role] || role, id = uuid();
    await db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,0)').bind(id, '', o.id, 'scan', name, size, req.gz ? 1 : 0, n, tcut(req.by, 60) || who, me.id || null, role, nowIso()).run();
    return { ok: true, id };
  }
  if ((op === 'chunk' || op === 'del') && req.fid) { /* patient-file scans: no lab order, no lab log */
    const f = await db.prepare("SELECT * FROM lab_file WHERE id=? AND del=0 AND lab=''").bind(String(req.fid)).first();
    if (f) {
      const mine = f.role === role || ['staff', 'consultant'].includes(role);
      if (op === 'del') { if (!mine) return { ok: false, error: 'فایل را فقط کسی که گذاشته یا پذیرش حذف می‌کند.' }; await db.batch([db.prepare('UPDATE lab_file SET del=1 WHERE id=?').bind(f.id), db.prepare('DELETE FROM lab_fchunk WHERE fid=?').bind(f.id), lbump(db)]); return { ok: true }; }
      if (f.done) return { ok: true, done: 1 };
      if (f.role !== role) return { ok: false, error: 'این کار مجاز نیست.' };
      const i = Number(req.i), d = String(req.d || '');
      if (!Number.isInteger(i) || i < 0 || i >= f.n || !d || d.length > L2_CH || !/^[A-Za-z0-9+/=]+$/.test(d)) return { ok: false, error: 'تکه‌ی فایل نامعتبر است.' };
      await db.prepare('INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES (?,?,?)').bind(f.id, i, d).run();
      const c = await db.prepare('SELECT COUNT(*) c FROM lab_fchunk WHERE fid=?').bind(f.id).first();
      if (c.c >= f.n) { await db.batch([db.prepare('UPDATE lab_file SET done=1, at=? WHERE id=?').bind(nowIso(), f.id), lbump(db)]); return { ok: true, done: 1 }; }
      return { ok: true, done: 0 };
    }
  }
  if (op === 'plist') {
    const { results } = await db.prepare("SELECT id, kind, name, size, gz, n, done, by, role, at FROM lab_file WHERE plan=? AND lab='' AND del=0 ORDER BY at").bind(String(req.pid || '')).all();
    return { ok: true, files: results };
  }
  if (op === 'attach') {
    if (role === 'manager') return { ok: false, error: 'مدیر فایل اضافه نمی‌کند.' };
    const f = await db.prepare("SELECT * FROM lab_file WHERE id=? AND del=0 AND lab=''").bind(String(req.fid || '')).first(); if (!f || !f.done) return { ok: false, error: 'این اسکن پیدا نشد یا کامل بارگذاری نشده.' };
    const l = await db.prepare('SELECT id, plan FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l || l.plan !== f.plan) return { ok: false, error: 'این سفارش پیدا نشد.' };
    const ex = await db.prepare('SELECT id FROM lab_file WHERE lab=? AND name=? AND size=? AND del=0').bind(l.id, f.name, f.size).first(); if (ex) return { ok: true, id: ex.id, same: 1 };
    const id = uuid();
    await db.batch([db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,1,?,?,?,?,0)').bind(id, l.id, l.plan, 'scan', f.name, f.size, f.gz, f.n, f.by, f.uid, role, nowIso()),
      db.prepare('INSERT INTO lab_fchunk (fid,i,d) SELECT ?, i, d FROM lab_fchunk WHERE fid=?').bind(id, f.id), lbump(db)]);
    try { await l2AutoScan(db, l.id); } catch (e) { }
    return { ok: true, id };
  }
  /* lab8: the name keeps its extension; the file row as it was before the change, for the «نظارت» event */
  if (op === 'begin') req = Object.assign({}, req, { name: l8FName(req.name) });
  const f0 = op === 'del' || op === 'chunk' ? await db.prepare('SELECT * FROM lab_file WHERE id=?').bind(String(req.fid || '')).first() : null;
  const upEv = async () => { if (f0 && !f0.done) await l8Ev(db, req, f0.lab, 'fileUp', { detail: f0.name + ' (' + Math.round((f0.size || 0) / 1024) + ' KB)' }); };
  /* lab2: files of a lab order */
  const me = await l2Me(db, req), who = me.name || ROLE_LBL_S[role] || role;
  const mine = f => role === 'lab' ? (me.id ? f.uid === me.id : (!f.uid && f.role === 'lab')) || me.sup : f.role === role;
  if (op === 'begin') {
    const l = await db.prepare('SELECT id, plan, st FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
    if (role === 'manager') return { ok: false, error: 'مدیر فایل اضافه نمی‌کند.' };
    const name = tcut(String(req.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), 120), size = Number(req.size) || 0, n = Number(req.n) || 0, kind = L2_FK.includes(req.kind) ? req.kind : 'other';
    if (!L2_EXT.test(name)) return { ok: false, error: 'نوع این فایل پذیرفته نیست (STL، PLY، OBJ، ZIP، عکس، PDF، ویدئو).' };
    if (size <= 0 || size > L2_MAXF) return { ok: false, error: 'حجم فایل بیش از ۱۲۰ مگابایت است.' };
    if (n < 1 || n > 200) return { ok: false, error: 'درخواست نامعتبر' };
    const c = await db.prepare('SELECT COUNT(*) c FROM lab_file WHERE lab=? AND del=0').bind(l.id).first(); if (c && c.c >= 60) return { ok: false, error: 'این سفارش بیش از ۶۰ فایل دارد.' };
    const id = uuid();
    await db.prepare('INSERT INTO lab_file (id,lab,plan,kind,name,size,gz,n,done,by,uid,role,at,del) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,0)').bind(id, l.id, l.plan, kind, name, size, req.gz ? 1 : 0, n, who, me.id || null, role, nowIso()).run();
    return { ok: true, id };
  }
  const f = await db.prepare('SELECT * FROM lab_file WHERE id=? AND del=0').bind(String(req.fid || '')).first(); if (!f) return { ok: false, error: 'این فایل پیدا نشد.' };
  if (op === 'chunk') {
    if (f.done) { await upEv(); return { ok: true, done: 1 }; } /* upEv: only when the row was not yet done when f0 was read */
    if (!mine(f)) return { ok: false, error: 'این کار مجاز نیست.' };
    const i = Number(req.i), d = String(req.d || '');
    if (!Number.isInteger(i) || i < 0 || i >= f.n || !d || d.length > L2_CH || !/^[A-Za-z0-9+/=]+$/.test(d)) return { ok: false, error: 'تکه‌ی فایل نامعتبر است.' };
    await db.prepare('INSERT OR REPLACE INTO lab_fchunk (fid,i,d) VALUES (?,?,?)').bind(f.id, i, d).run();
    const c = await db.prepare('SELECT COUNT(*) c FROM lab_fchunk WHERE fid=?').bind(f.id).first();
    if (c.c >= f.n) { await db.batch([db.prepare('UPDATE lab_file SET done=1, at=? WHERE id=?').bind(nowIso(), f.id), lbump(db)]); if (f.role !== 'lab') await l2AutoScan(db, f.lab); await upEv(); return { ok: true, done: 1 }; }
    return { ok: true, done: 0 };
  }
  if (op === 'get') {
    if (!f.done) return { ok: false, error: 'بارگذاری این فایل کامل نشده.' };
    const i = Number(req.i) || 0, c = await db.prepare('SELECT d FROM lab_fchunk WHERE fid=? AND i=?').bind(f.id, i).first();
    if (!c) return { ok: false, error: 'تکه‌ی فایل پیدا نشد.' };
    return { ok: true, d: c.d, n: f.n, gz: f.gz, name: f.name, size: f.size };
  }
  if (op === 'del') {
    if (!mine(f) && !(role !== 'lab' && ['staff', 'consultant'].includes(role) && f.role !== 'lab')) return { ok: false, error: 'فایل را فقط کسی که گذاشته (یا سرپرست) حذف می‌کند.' };
    await db.batch([db.prepare('UPDATE lab_file SET del=1 WHERE id=?').bind(f.id), db.prepare('DELETE FROM lab_fchunk WHERE fid=?').bind(f.id), lbump(db)]);
    if (f0) await l8Ev(db, req, f0.lab, 'fileDel', { detail: f0.name });
    return { ok: true };
  }
  return { ok: false, error: 'درخواست نامعتبر' };
}
/* steps: only on my orders; referring others stays with reception */
{ const _s40 = labStep; labStep = async function (db, req) { const me = await m40Me(db, req);
  if (me && !req._m40in) { if (String(req.op || '') === 'assign') return M40_NO; if (!(await m40Mine(db, me, req.lid))) return M40_NOT; req._m40in = 1; }
  return _s40.apply(this, arguments); }; }
/* the rest of the lab operations */
const M40_OPS = { perf: 1, seen: 1 };
{ const _l40 = lab5; lab5 = async function (db, req, role) { const op = String((req && req.op) || '');
  if (role === 'lab' && op === 'm40mine') { const me = await l2Me(db, req); if (!me.id) return { ok: true, items: [], days: 0 };
    const days = Math.max(0, Math.min(3650, Number(req.days) || 0)), since = days ? new Date(Date.now() - days * 864e5).toISOString() : '';
    const { results } = await db.prepare(`SELECT s.id AS sid, s.lab, s.dname, s.done_at, s.part, l.no, l.name, l.st, l.due, l.data FROM lab_step s JOIN labs l ON l.id=s.lab WHERE s.done_by=? AND s.st='done' AND COALESCE(s.done_at,'')>=? ORDER BY s.done_at DESC LIMIT 400`).bind(me.id, since).all();
    return { ok: true, days, items: results.map(x => { const d = parse(x.data, {}) || {}, p = x.part && (d.parts || []).find(v => v.p === x.part); return { sid: x.sid, lid: x.lab, no: x.no || null, name: x.name, st: x.st, due: x.due, dname: x.dname, at: x.done_at, part: p ? p.label : '', teeth: Array.isArray(d.teeth) ? d.teeth : [], wt: d.wtName || d.type || '', del: d.del ? 1 : 0 }; }) }; }
  const me = role === 'lab' ? await m40Me(db, req) : null;
  if (me) {
    if (op === 'boot') { const r = await _l40.apply(this, arguments); if (!r || !r.ok) return r; return { ok: true, set: { lab_name: (r.set || {}).lab_name || '' }, accts: [], plists: [], boxes: [], me: r.me, m40: 1 }; }
    if (op === 'bstats') return { ok: true, today: 0, month: 0, all: 0, docs: 0, accts: 0, m40: 1 };
    if (!M40_OPS[op]) return M40_NO; if (!req.lid || !(await m40Mine(db, me, req.lid))) return M40_NOT; req._m40in = 1; }
  return _l40.apply(this, arguments); }; }
/* definitions: names only (needed for department names and choosing the next person) — checked in labDefs (lab/027) */
/* starting, creating, searching patients, changing the order state, returns from the clinic: not for a plain employee when called directly
   (req._m40in marks a call made from inside an allowed step operation; the dispatcher removes that mark from every incoming request) */
{ const wrap1 = f => async function (db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return f.apply(this, arguments); };
  const wrapN = f => async function (db, req) { if (req && !req._m40in) { const me = await m40Me(db, req); if (me && !(await l15New(db, me, req.lid))) return M40_NO; } return f.apply(this, arguments); }; /* lab15 #2 */
  labSet = wrap1(labSet); labStart = wrapN(labStart); lab4Start = wrapN(lab4Start); lab4New = wrap1(lab4New); lab4Pats = wrap1(lab4Pats); lab4Find = wrap1(lab4Find); labRet = wrap1(labRet); }

