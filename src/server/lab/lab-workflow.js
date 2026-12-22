/* ---------- lab2: lab workflow inside the lab cartable (departments → processes → steps, workbench, returns, files) ---------- */
const L2_SEED = {"d":[[101,"اسکن",{"upload":1},1,1],[102,"طراحی",{"upload":1},1,2],[103,"ساخت",{},1,3],[104,"پرداخت",{},1,4],[105,"ارسال کار نهایی",{},1,5]],"p":[[101,"پروسه‌ی نمونه",[[101,0],[102,0],[103,0],[104,0],[105,0]],1]],"w":[[101,"نوع کار نمونه",101,1,1]],"c":["A1","A2","A3","A3.5","B1","B2","C1","D2"],"s":[]};
const L2_FK = ['scan', 'design', 'photo', 'other'];
const L2_EXT = /\.(stl|ply|obj|zip|rar|7z|dcm|3oxz|constructioninfo|jpg|jpeg|png|webp|heic|pdf|mp4|mov|html|htm|txt|webm|ogg|oga|m4a|mp3|wav|aac)$/i;
const L2_CH = 1450000, L2_MAXF = 120 * 1024 * 1024;
let L2_READY = false, L2_DC = null;
async function l2Init(db) {
  if (L2_READY) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_dept (id INTEGER PRIMARY KEY, name TEXT, flags TEXT, active INTEGER, sort INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_proc (id INTEGER PRIMARY KEY, name TEXT, steps TEXT, active INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_wt (id INTEGER PRIMARY KEY, name TEXT, proc INTEGER, active INTEGER, sort INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_step (id TEXT PRIMARY KEY, lab TEXT, idx INTEGER, dept INTEGER, dname TEXT, grp INTEGER, st TEXT, asg TEXT, asg_name TEXT, acc_by TEXT, acc_name TEXT, acc_at TEXT, done_by TEXT, done_name TEXT, done_at TEXT, note TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS lab_step_lab ON lab_step(lab)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_ret (id TEXT PRIMARY KEY, lab TEXT, plan TEXT, at TEXT, day TEXT, kind TEXT, dept INTEGER, dname TEXT, suser TEXT, designer TEXT, reason TEXT, by TEXT, wt TEXT, no INTEGER, name TEXT)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS lab_ret_day ON lab_ret(day)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_file (id TEXT PRIMARY KEY, lab TEXT, plan TEXT, kind TEXT, name TEXT, size INTEGER, gz INTEGER, n INTEGER, done INTEGER, by TEXT, uid TEXT, role TEXT, at TEXT, del INTEGER)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS lab_file_lab ON lab_file(lab)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lab_fchunk (fid TEXT, i INTEGER, d TEXT, PRIMARY KEY (fid, i))`)
  ]);
  for (const [t, c] of [['labs', 'no INTEGER'], ['users', 'lab TEXT']]) { try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${c}`).run(); } catch (e) { } }
  if (!(await kvGet(db, 'l2seed'))) {
    const S = L2_SEED, now = nowIso(), ops = [];
    S.d.forEach(([id, name, fl, act, sort]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_dept (id,name,flags,active,sort) VALUES (?,?,?,?,?)').bind(id, name, JSON.stringify(fl || {}), act ? 1 : 0, sort || 0)));
    S.p.forEach(([id, name, steps, act]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_proc (id,name,steps,active) VALUES (?,?,?,?)').bind(id, name, JSON.stringify(steps.map(([d, g]) => ({ d, g: g || 0 }))), act ? 1 : 0)));
    S.w.forEach(([id, name, proc, act, sort]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,?,?)').bind(id, name, proc || null, act ? 1 : 0, sort || 0)));
    const ex = new Set((await db.prepare(`SELECT name FROM users WHERE role='lab'`).all()).results.map(u => u.name));
    S.s.filter(([n]) => !ex.has(n)).forEach(([n, depts, sup, rec, des]) => ops.push(db.prepare('INSERT INTO users (id,name,role,ph,pk,active,created,upd,by,lab) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(uuid(), n, 'lab', null, null, 0, now, now, 'سامانه‌ی لابراتوار', JSON.stringify({ depts, sup: sup ? 1 : 0, recep: rec ? 1 : 0, designer: des ? 1 : 0 }))));
    ops.push(kvSet(db, 'l2colors', JSON.stringify(S.c)), kvSet(db, 'l2seed', now), kvSet(db, 'l2ver', String(Date.now())));
    for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  }
  { const r = await db.prepare('SELECT id FROM labs WHERE no IS NULL ORDER BY created').all();
    if (r.results.length) { let n = Math.max(Number((await db.prepare('SELECT MAX(no) m FROM labs').first() || {}).m) || 1000, await m33Hw(db, 'labs')); /* audit2 #13 */ await db.batch(r.results.map(x => db.prepare('UPDATE labs SET no=? WHERE id=?').bind(++n, x.id))); } }
  L2_READY = true;
}
const l2bump = db => kvSet(db, 'l2ver', String(Date.now()));
async function l2Defs(db) {
  const v = (await kvGet(db, 'l2ver')) || '0';
  if (L2_DC && L2_DC.v === v) return L2_DC.d;
  const [d, p, w, c, u] = await Promise.all([db.prepare('SELECT * FROM lab_dept ORDER BY sort, id').all(), db.prepare('SELECT * FROM lab_proc ORDER BY name').all(), db.prepare('SELECT * FROM lab_wt ORDER BY sort, id').all(), kvGet(db, 'l2colors'),
    db.prepare(`SELECT id, name, active, lab, CASE WHEN ph IS NOT NULL AND ph<>'' THEN 1 ELSE 0 END hp FROM users WHERE role='lab' ORDER BY name`).all()]);
  const out = { v, depts: d.results.map(x => ({ id: x.id, name: x.name, flags: parse(x.flags, {}) || {}, active: x.active ? 1 : 0, sort: x.sort || 0 })),
    procs: p.results.map(x => ({ id: x.id, name: x.name, steps: parse(x.steps, []) || [], active: x.active ? 1 : 0 })),
    wts: w.results.map(x => ({ id: x.id, name: x.name, proc: x.proc || null, active: x.active ? 1 : 0, sort: x.sort || 0 })),
    colors: parse(c, []) || [],
    staff: u.results.map(x => { const L = parse(x.lab, {}) || {}; return { id: x.id, name: x.name, active: x.active ? 1 : 0, hp: x.hp ? 1 : 0, depts: Array.isArray(L.depts) ? L.depts : [], sup: L.sup ? 1 : 0, recep: L.recep ? 1 : 0, designer: L.designer ? 1 : 0, nw: L.nw ? 1 : 0 }; }) };
  L2_DC = { v, d: out }; return out;
}
/* who is acting in the lab view */
async function l2Me(db, req) {
  const u = req._user;
  if (req._role !== 'lab') return { id: '', name: tcut(req.by, 60), role: req._role, clinic: 1 };
  if (!u || !u.id) return { id: 'shared', name: 'لابراتوار', shared: 1, depts: [], sup: 1, recep: 1, designer: 0, free: await l3Free(db) };
  const r = await db.prepare('SELECT name, lab FROM users WHERE id=?').bind(u.id).first(); const L = parse(r && r.lab, {}) || {};
  /* lab15 #1 (owner, 2026-12-13): a designer (not supervisor) sees only the works referred to him, like a plain employee, even when «پذیرش» is ticked;
     #2: nw («پذیرش کار تازه») = a plain employee who also sees, opens and starts the new works (no money, not the supervisor) */
  return { id: u.id, name: (r && r.name) || u.name, depts: (Array.isArray(L.depts) ? L.depts : []).map(Number), sup: L.sup ? 1 : 0, recep: L.sup || (L.recep && !L.designer) ? 1 : 0, designer: L.designer ? 1 : 0, nw: L.nw && !L.sup ? 1 : 0, free: await l3Free(db) };
}
/* lab15 #3 (owner, 2026-12-13): the file a department must leave before «پایان کار» is of its own kind: اسکن → scan, طراحی → design (flags.fk overrides; other departments with «فایل لازم»: any file of that person). The supervisor may finish without it. */
const L15_KN = { scan: 'اسکن', design: 'طراحی', photo: 'عکس', other: 'سایر' };
function l15Kind(dp) { const f = (dp && dp.flags) || {}; if (f.fk && L15_KN[f.fk]) return f.fk; const n = String((dp && (dp.name || dp.dname)) || ''); return /اسکن|scan/i.test(n) ? 'scan' : /طراح|design|cad/i.test(n) ? 'design' : ''; }
const l2Done = s => s.st === 'done' || s.st === 'skip';
/* layers: lab2 + lab6 (availability is per part) */
function l2Avail(steps, s, lst) {
  if (s && s.part) steps = steps.filter(t => (t.part || '') === s.part);
  if (s.st !== 'pend' || lst !== 'making') return false;
  for (const t of steps) { if (t.idx >= s.idx) continue; if (t.grp > 0 && t.grp === s.grp) continue; if (!l2Done(t)) return false; }
  return true;
}
const l2CanWork = (me, s) => !!me.id && (me.sup || (s.asg ? s.asg === me.id : (me.depts.includes(Number(s.dept)) || (me.free || []).includes(Number(s.dept)))));
/* layers: lab2 + lab6 (the current step is per part when the order has parts) */
function l2Cur(steps) {
  if (steps.some(s => s.part)) {
    const t = steps.length, n = steps.filter(l2Done).length, cur = [], by = [];
    for (const p of [...new Set(steps.map(s => s.part || ''))]) { const ss = steps.filter(s => (s.part || '') === p), acc = ss.filter(s => s.st === 'acc'); cur.push(...(acc.length ? acc : ss.filter(s => s.st === 'pend' && l2Avail(steps, s, 'making')))); by.push(...acc.map(s => s.acc_name)); }
    return { t, n, d: [...new Set(cur.map(s => s.dname))].join('، '), all: t > 0 && n === t ? 1 : 0, by: [...new Set(by.filter(Boolean))].join('، ') };
  }
  const t = steps.length, n = steps.filter(l2Done).length, acc = steps.filter(s => s.st === 'acc'), pend = steps.filter(s => s.st === 'pend');
  const cur = acc.length ? acc : pend.filter(s => l2Avail(steps, s, 'making'));
  return { t, n, d: cur.map(s => s.dname).join('، '), all: t > 0 && n === t ? 1 : 0, by: acc.map(s => s.acc_name).filter(Boolean).join('، ') };
}
const l2Steps = async (db, lid) => (await db.prepare('SELECT * FROM lab_step WHERE lab=? ORDER BY idx').bind(lid).all()).results;
async function l2SaveCur(db, l, data, ops, extraLog) {
  const steps = await l2Steps(db, l.id); data.cur = l2Cur(steps);
  const log = parse(l.log, []) || []; if (extraLog) log.push(extraLog);
  ops.push(db.prepare('UPDATE labs SET data=?, log=?, upd=? WHERE id=?').bind(JSON.stringify(data), JSON.stringify(log.slice(-80)), nowIso(), l.id), lbump(db));
  return data.cur;
}
/* a return (redo, reopen, renew) with the designer and the person of the step */
async function l2Ret(db, l, kind, steps, step, reason, by) {
  const isD = s => /طراح|design|cad/i.test(String(s && s.dname || ''));
  const who = s => s && (s.done_name || s.acc_name || s.asg_name) || '';
  const dw = s => s && s.st !== 'skip' ? who(s) : '';
  let des = step && isD(step) && dw(step) ? dw(step) : ''; if (!des) for (const s of steps || []) if (isD(s) && dw(s)) des = dw(s);
  const d = parse(l.data, {}) || {}; if (!des && d.designer) des = d.designer.name || '';
  return db.prepare('INSERT INTO lab_ret (id,lab,plan,at,day,kind,dept,dname,suser,designer,reason,by,wt,no,name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(uuid(), l.id, l.plan, nowIso(), tehranDay(), kind, step ? step.dept : null, step ? step.dname : '', step ? who(step) : '', des, tcut(reason, 1000), tcut(by, 60), tcut(d.wt, 120), l.no || null, l.name || '');
}
async function l2Build(db, l, proc, defs, fromIdx, designer) {
  const ops = []; let steps = await l2Steps(db, l.id);
  if (fromIdx >= 0 && steps.length) {
    steps.filter(s => s.idx >= fromIdx && (s.part || '') === ((steps.find(z => z.idx === fromIdx) || {}).part || '')).forEach(s => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL, dc=NULL WHERE id=?`).bind(s.id)));
  } else {
    ops.push(db.prepare('DELETE FROM lab_step WHERE lab=?').bind(l.id));
    proc.steps.forEach((s, i) => { const dp = defs.depts.find(x => x.id === Number(s.d));
      const des = designer && dp && /طراح|design|cad/i.test(dp.name);
      ops.push(db.prepare('INSERT INTO lab_step (id,lab,idx,dept,dname,grp,st,asg,asg_name) VALUES (?,?,?,?,?,?,?,?,?)').bind(uuid(), l.id, i, Number(s.d), dp ? dp.name : '؟', Number(s.g) || 0, 'pend', des ? designer.id : null, des ? designer.name : null)); });
  }
  return ops;
}
/* layers: lab2 + lab6 (lab/036: an order with parts starts by l6StartParts; a full start moves data.parts to data.partsOld)
   + lab8 (lab/087: the box must be in the list; «نظارت» events start / box) + m36 (lab/146: m36Mig first; the work type is remembered
   for the order's stage, then m36After — errors there are swallowed). Order: m36Mig → box check → lab6/lab2 start → lab8 events → m36.
   m40 (lab/148) still wraps it. */
async function labStart__0(db, req) {
  await m36Mig(db);
  const req0 = req, l0 = await db.prepare('SELECT st, data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), b0 = l0 ? String((parse(l0.data, {}) || {}).box || '') : '';
  if (req.box !== undefined && String(req.box).trim()) { try { req = Object.assign({}, req, { box: await l8BoxOk(db, req.box) }); } catch (x) { return { ok: false, error: x.message }; } }
  /* after a successful start (both paths): lab8 events with the checked req, then m36 with the request as it came */
  const after = async r => {
    if (r && r.ok) { const l1 = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), d = parse(l1 && l1.data, {}) || {}, from = req.from !== undefined && req.from !== '' && req.from !== null && Number(req.from) >= 0;
      await l8Ev(db, req, req.lid, 'start', { detail: (from ? 'شروع اصلاح از مرحله‌ی ' + (Number(req.from) + 1) : 'دریافت و شروع کار') + (d.wt ? ' · ' + d.wt : '') + (d.procName ? ' · پروسه ' + d.procName : '') });
      if (String(d.box || '') !== b0) await l8Ev(db, req, req.lid, 'box', { detail: 'جعبه: ' + (b0 || '—') + ' ← ' + (d.box || '—') }); }
    if (r && r.ok) {
      try { const from = req0.from !== undefined && req0.from !== '' && req0.from !== null && Number(req0.from) >= 0, f = l0 ? (parse(l0.data, {}) || {}).for : '';
        if (!from && req0.wt && f && !(Array.isArray(req0.parts) && req0.parts.length)) { const m = parse(await kvGet(db, 'm36:stwt'), {}) || {}; if (String(m[f]) !== String(Number(req0.wt))) { m[f] = Number(req0.wt); await db.batch([kvSet(db, 'm36:stwt', JSON.stringify(m))]); } }
        await m36After(db, req0.lid, { next: req0.asg }); } catch (e) { console.error('m36 after start', e && e.message); }
    }
    return r; };
  await l6Init(db);
  if (Array.isArray(req.parts) && req.parts.length) return after(await l6StartParts(db, req));
  const me = await l2Me(db, req); if (!me.recep && !me.sup && !me.nw) return { ok: false, error: 'شروع کار با حساب پذیرش یا سرپرست لابراتوار است.' };
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps0 = await l2Steps(db, l.id);
  if (!['new', 'recv', 'redo'].includes(l.st) && !(l.st === 'making' && !steps0.length)) return { ok: false, error: 'این سفارش در حال ساخت است یا بسته شده.' };
  const defs = await l2Defs(db), d = parse(l.data, {}) || {};
  const wt = defs.wts.find(w => w.id === Number(req.wt)), from = steps0.length && Number.isInteger(Number(req.from)) && Number(req.from) >= 0 && req.from !== '' && req.from !== null ? Number(req.from) : -1;
  if (from < 0 && !wt) return { ok: false, error: 'نوع کار را انتخاب کنید.' };
  const proc = defs.procs.find(p => p.id === Number(req.proc || (wt && wt.proc)));
  if (from < 0 && (!proc || !proc.steps.length)) return { ok: false, error: 'برای این نوع کار پروسه تعریف نشده؛ پروسه را انتخاب کنید.' };
  if (from >= 0 && !steps0.some(s => s.idx === from)) return { ok: false, error: 'مرحله‌ی انتخاب‌شده پیدا نشد.' };
  let designer = null; if (req.designer) { const s = defs.staff.find(x => x.id === String(req.designer)); if (!s) return { ok: false, error: 'طراح پیدا نشد.' }; designer = { id: s.id, name: s.name }; }
  const ops = await l2Build(db, l, proc, defs, from, designer);
  if (from < 0) { d.wt = wt.name; d.wtid = wt.id; d.proc = proc.id; d.procName = proc.name; if (designer) d.designer = designer; else delete d.designer; d.renew = (Number(d.renew) || 0) + (steps0.length ? 1 : 0); }
  else if (designer) { d.designer = designer; ops.push(db.prepare(`UPDATE lab_step SET asg=?, asg_name=? WHERE lab=? AND idx>=? AND (dname LIKE '%طراح%')`).bind(designer.id, designer.name, l.id, from)); }
  if (req.box !== undefined) d.box = tcut(req.box, 20);
  if (req.colors !== undefined) d.colors = (Array.isArray(req.colors) ? req.colors : []).map(c => tcut(c, 12)).filter(Boolean).slice(0, 6);
  if (req.prio !== undefined) d.prio = req.prio === 'urgent' ? 'urgent' : '';
  const now = nowIso(), note = tcut(req.note, 500);
  const fromS = from >= 0 ? steps0.find(s => s.idx === from) : null;
  const msg = from >= 0 ? 'شروع اصلاح از مرحله‌ی «' + fromS.dname + '»' : (steps0.length ? 'شروع دوباره (همه‌ی مراحل): ' : 'دریافت و شروع کار: ') + wt.name + (designer ? ' · طراح: ' + designer.name : '') + m27Drop(d, steps0.map(s => s.id), me.name);
  ops.push(db.prepare(`UPDATE labs SET st='making' WHERE id=?`).bind(l.id), bump(db));
  await db.batch(ops);
  const ops2 = []; await l2SaveCur(db, Object.assign({}, l, { st: 'making' }), d, ops2, { st: 'making', at: now, by: me.name, note: msg + (note ? ' — ' + note : ''), lab: 1 });
  await db.batch(ops2);
  await l2AutoScan(db, l.id);
  if (!(req.from !== '' && req.from !== null && req.from !== undefined && Number(req.from) >= 0)) { const l6 = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(String(req.lid || '')).first(); const d6 = l6 ? parse(l6.data, {}) || {} : {}; if (d6.parts) { d6.partsOld = (d6.partsOld || []).concat(d6.parts).slice(-16); delete d6.parts; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d6), l6.id).run(); } }
  return after({ ok: true });
}
/* labStart layer 1 (was lab/employee-order-access.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function labStart(db, req) { if (req && !req._m40in) { const me = await m40Me(db, req); if (me && !(await l15New(db, me, req.lid))) return M40_NO; } return labStart__0.apply(this, arguments); } /* lab15 #2 */
async function labStep__0(db, req) {
  const me = await l2Me(db, req);
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const steps = await l2Steps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (!s) return { ok: false, error: 'این مرحله پیدا نشد.' };
  const op = String(req.op || ''), text = tcut(req.text, 1000), now = nowIso(), d = parse(l.data, {}) || {}, ops = [];
  const defs = await l2Defs(db), dp = defs.depts.find(x => x.id === Number(s.dept)) || { flags: {} };
  if (!me.id) return { ok: false, error: 'برای کار روی مراحل با حساب شخصی خودتان وارد شوید.' };
  if (['done', 'cancel'].includes(l.st)) return { ok: false, error: 'این سفارش بسته شده است.' };
  let logE = null;
  if (op === 'accept' || op === 'done' || op === 'quick') {
    if (!l2CanWork(me, s)) return { ok: false, error: 'این مرحله در دپارتمان‌های شما نیست.' };
    let st = s.st, accBy = s.acc_by, accAt = s.acc_at;
    if (op === 'accept' || op === 'quick') {
      if (!l2Avail(steps, s, l.st)) return { ok: false, error: 'نوبت این مرحله نرسیده یا قبلاً پذیرش شده است.' };
      if (op === 'quick' && dp.flags.upload && !me.sup && !(await db.prepare("SELECT 1 x FROM lab_file WHERE lab=? AND uid=? AND done=1 AND del=0 AND at>=? AND (?='' OR kind=?) LIMIT 1").bind(l.id, me.id, l3Since(steps, s, l), l15Kind(dp), l15Kind(dp)).first())) return { ok: false, error: 'برای پایان کار این بخش باید فایل «' + (L15_KN[l15Kind(dp)] || 'این بخش') + '» را خودتان بارگذاری کنید.', needFile: 1, kind: l15Kind(dp) };
      const ra = await db.prepare(`UPDATE lab_step SET st='acc', acc_by=?, acc_name=?, acc_at=? WHERE id=? AND st='pend'`).bind(me.id, me.name, now, s.id).run();
      if (!ra.meta || !ra.meta.changes) return { ok: false, error: 'این مرحله را همین الان شخص دیگری پذیرش کرد.' };
      if (!dp.flags.single && op !== 'quick') { const o2 = []; await l2SaveCur(db, l, d, o2); o2.push(bump(db)); await db.batch(o2); return { ok: true }; }
      st = 'acc'; accBy = me.id; accAt = now;
    }
    if (st !== 'acc') return { ok: false, error: 'اول مرحله را پذیرش کنید.' };
    if (accBy !== me.id && !me.sup) return { ok: false, error: 'این مرحله را شخص دیگری پذیرش کرده است.' };
    if (dp.flags.upload && !me.sup) { const f = await db.prepare("SELECT 1 x FROM lab_file WHERE lab=? AND uid=? AND done=1 AND del=0 AND at>=? AND (?='' OR kind=?) LIMIT 1").bind(l.id, me.id, op === 'quick' ? l3Since(steps, s, l) : (accAt || now), l15Kind(dp), l15Kind(dp)).first(); if (!f) { if (ops.length) await db.batch(ops); return { ok: false, error: 'برای پایان کار این بخش باید فایل «' + (L15_KN[l15Kind(dp)] || 'این بخش') + '» را خودتان بارگذاری کنید.', needFile: 1, kind: l15Kind(dp) }; } }
    ops.push(db.prepare(`UPDATE lab_step SET st='done', done_by=?, done_name=?, done_at=?, note=COALESCE(NULLIF(?,''),note) WHERE id=?`).bind(me.id, me.name, now, text, s.id));
    await db.batch(ops); const o2 = []; const cur = await l2SaveCur(db, l, d, o2, null);
    if (cur.all) { const lg = parse(l.log, []) || []; lg.push({ st: '', at: now, by: me.name, note: 'همه‌ی مراحل ساخت انجام شد؛ آماده‌ی ارسال', lab: 1 }); o2.push(db.prepare('UPDATE labs SET log=? WHERE id=?').bind(JSON.stringify(lg.slice(-80)), l.id)); }
    o2.push(bump(db)); await db.batch(o2); return { ok: true, all: cur.all };
  }
  if (op === 'note') { if (!me.sup && !l2CanWork(me, s)) return { ok: false, error: 'این مرحله در دپارتمان‌های شما نیست.' }; if (!text) return { ok: false, error: 'متن یادداشت را بنویسید.' };
    ops.push(db.prepare('UPDATE lab_step SET note=? WHERE id=?').bind(text, s.id)); await db.batch(ops); const o2 = []; await l2SaveCur(db, l, d, o2); await db.batch(o2); return { ok: true }; }
  if (!me.sup) return { ok: false, error: 'این کار فقط با حساب سرپرست لابراتوار ممکن است.' };
  if (op === 'assign') {
    let id = String(req.uid || ''), name = '';
    if (id) { const u = defs.staff.find(x => x.id === id); if (!u) return { ok: false, error: 'کارمند پیدا نشد.' }; name = u.name; }
    ops.push(db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(id || null, name || null, s.id));
    if (/طراح|design|cad/i.test(s.dname)) { if (id) d.designer = { id, name }; else delete d.designer; }
    logE = { st: '', at: now, by: me.name, note: id ? `ارجاع مرحله‌ی «${s.dname}» به ${name}` : `برداشتن ارجاع مرحله‌ی «${s.dname}»`, lab: 1 };
  } else if (op === 'reopen') {
    if (l.st !== 'making') return { ok: false, error: 'فقط در حال ساخت ممکن است.' };
    if (s.st === 'pend') return { ok: false, error: 'این مرحله هنوز انجام نشده.' };
    if (!text) return { ok: false, error: 'دلیل برگشت را بنویسید.' };
    ops.push(await l2Ret(db, l, 'refresh', steps, s, text, me.name));
    steps.filter(x => x.idx >= s.idx && (x.part || '') === (s.part || '')).forEach(x => ops.push(db.prepare(`UPDATE lab_step SET st='pend', acc_by=NULL, acc_name=NULL, acc_at=NULL, done_by=NULL, done_name=NULL, done_at=NULL, dc=NULL WHERE id=?`).bind(x.id)));
    d.rets = (Number(d.rets) || 0) + 1;
    logE = { st: '', at: now, by: me.name, note: `برگشت به مرحله‌ی «${s.dname}»: ${text}`, lab: 1 };
  } else if (op === 'skip') {
    if (s.st === 'done' || s.st === 'skip') return { ok: false, error: 'این مرحله بسته است.' };
    ops.push(db.prepare(`UPDATE lab_step SET st='skip', done_by=?, done_name=?, done_at=?, note=COALESCE(NULLIF(?,''),note) WHERE id=?`).bind(me.id, me.name, now, text, s.id));
    logE = { st: '', at: now, by: me.name, note: `رد شدن از مرحله‌ی «${s.dname}»` + (text ? ': ' + text : ''), lab: 1 };
  } else return { ok: false, error: 'درخواست نامعتبر' };
  await db.batch(ops); const o2 = []; await l2SaveCur(db, l, d, o2, logE); o2.push(bump(db)); await db.batch(o2);
  return { ok: true };
}
/* labStep layer 1 (was lab/087-lab-steps-start-status-files-the.js) */
async function labStep__1(db, req) {
  const s0 = await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(String(req.sid || '')).first(), op = String(req.op || '');
  const r = await labStep__0.apply(this, arguments);
  if (r && r.ok && s0) { const s1 = (await db.prepare('SELECT * FROM lab_step WHERE id=?').bind(s0.id).first()) || s0, o = { step: s0.dname, dept: String(s0.dept) };
    if (op === 'accept') { await l8Ev(db, req, s0.lab, 'accept', o); if (s1.st === 'done') await l8Ev(db, req, s0.lab, 'done', o); }
    else if (op === 'quick' || op === 'done') await l8Ev(db, req, s0.lab, 'done', Object.assign({ detail: tcut(req.text, 200) }, o));
    else if (op === 'assign') await l8Ev(db, req, s0.lab, 'assign', Object.assign({ detail: s1.asg_name ? 'ارجاع به ' + s1.asg_name : 'برداشتن ارجاع' }, o));
    else if (op === 'reopen') await l8Ev(db, req, s0.lab, 'reopen', Object.assign({ detail: tcut(req.text, 300) }, o));
    else if (op === 'skip') await l8Ev(db, req, s0.lab, 'skip', Object.assign({ detail: tcut(req.text, 300) }, o));
    else if (op === 'note') await l8Ev(db, req, s0.lab, 'note', Object.assign({ detail: tcut(req.text, 300) }, o));
    if (r.all) await l8Ev(db, req, s0.lab, 'alldone', { detail: 'همه‌ی مراحل انجام شد؛ آماده‌ی ارسال' }); }
  return r; }
/* labStep layer 2 (was lab/department-settings.js) */
async function labStep__2(db, req) {
  try { const op = String((req && req.op) || ''); if (op === 'done' || op === 'quick') { const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
    if (l) { const steps = await l2Steps(db, l.id), s = steps.find(x => x.id === String(req.sid || '')); if (s && (s.st === 'pend' || s.st === 'acc')) { const dp = ((await l2Defs(db)).depts || []).find(d => d.id === Number(s.dept));
      if (dp && dp.flags && dp.flags.test) { const since = l3Since(steps, s, l), lg = parse(l.log, []) || [];
        if (!lg.some(g => g && /^ارسال جهت تست/.test(String(g.note || '')) && String(g.at || '') >= since)) return { ok: false, error: 'دپارتمان «' + (s.dname || dp.name) + '» باید پیش از تکمیل «ارسال جهت تست» شود؛ اول از منوی سفارش «ارسال جهت تست» را ثبت کنید.' }; } } } } } catch (e) { console.error('m26 labStep', e && e.message); }
  return labStep__1.apply(this, arguments);
}
/* labStep layer 3 (was lab/department-outsourcing.js) */
async function labStep__3(db, req) {
  const r = await labStep__2.apply(this, arguments);
  try { const op = String((req && req.op) || ''); if (r && r.ok && (op === 'done' || op === 'quick' || op === 'skip') && req.lid && req.sid) { const s = await db.prepare('SELECT st FROM lab_step WHERE id=?').bind(String(req.sid)).first(); if (s && l2Done(s)) { let by = ''; try { by = (await l2Me(db, req)).name || ''; } catch (e) { } await m27Back(db, req.lid, String(req.sid), by || 'لابراتوار', 1); } } } catch (e) { console.error('m27 labStep', e && e.message); }
  return r;
}
/* labStep layer 4 (was finance/failed-implant-line-exclusion.js) */
async function labStep__4(db, req) {
  const op = String((req && req.op) || ''), lid = String((req && req.lid) || ''), sid = String((req && req.sid) || '');
  try { if ((op === 'done' || op === 'quick') && lid && sid) { const l = await db.prepare('SELECT id, data, log FROM labs WHERE id=?').bind(lid).first(); const d = l ? (parse(l.data, {}) || {}) : {}, at = d.reop && d.reop[sid];
    if (at) { const s = await db.prepare('SELECT dept, dname, st FROM lab_step WHERE id=? AND lab=?').bind(sid, lid).first();
      if (s && (s.st === 'pend' || s.st === 'acc')) { const dp = ((await l2Defs(db)).depts || []).find(x => x.id === Number(s.dept));
        if (dp && dp.flags && dp.flags.test && !(parse(l.log, []) || []).some(g => g && /^ارسال جهت تست/.test(String(g.note || '')) && String(g.at || '') >= at)) return { ok: false, error: 'مرحله‌ی «' + (s.dname || dp.name) + '» دوباره باز شده است؛ پیش از تکمیل، «ارسال جهت تست» را دوباره ثبت کنید.' }; } } } } catch (e) { console.error('m30 labStep', e && e.message); }
  const r = await labStep__3.apply(this, arguments);
  try { if (r && r.ok && op === 'reopen' && lid && sid) { const l = await db.prepare('SELECT id, data FROM labs WHERE id=?').bind(lid).first(); if (l) { const d = parse(l.data, {}) || {}; d.reop = d.reop && typeof d.reop === 'object' ? d.reop : {}; d.reop[sid] = nowIso(); const ks = Object.keys(d.reop); if (ks.length > 60) delete d.reop[ks[0]];
    await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), l.id).run(); } } } catch (e) { console.error('m30 reopen', e && e.message); }
  return r;
}
/* labStep layer 5 (was lab/referral-flow.js) */
async function labStep__5(db, req) {
  await m36Mig(db);
  const op = String((req && req.op) || ''), s0 = await db.prepare('SELECT * FROM lab_step WHERE id=? AND lab=?').bind(String((req && req.sid) || ''), String((req && req.lid) || '')).first();
  if (op === 'back') return m36Back(db, req, s0);
  if (op === 'assign') return m36Assign(db, req, s0);
  if (s0 && (op === 'accept' || op === 'done' || op === 'quick')) {
    if (m36Fin(s0)) return { ok: false, error: 'مرحله‌ی «' + s0.dname + '» پذیرش ندارد؛ سفارش خودکار به «آماده‌ی خروج» می‌رود.' };
    if (!s0.asg) {
      const me = await l2Me(db, req);
      if (s0.st === 'acc' && m36Real(s0.acc_by)) await db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(s0.acc_by, s0.acc_name || '', s0.id).run();
      else if (s0.st === 'pend' && m36Real(me.id) && (me.recep || me.sup)) await db.prepare('UPDATE lab_step SET asg=?, asg_name=? WHERE id=?').bind(me.id, me.name || '', s0.id).run();
      else return { ok: false, error: 'این مرحله هنوز به کسی ارجاع نشده است؛ اول انجام‌دهنده را تعیین کنید.', needAsg: 1 };
    }
  }
  const r = await labStep__4.apply(this, arguments);
  if (r && r.ok && req && req.lid) {
    try { const cur = await m36After(db, req.lid, { next: (op === 'done' || op === 'quick' || op === 'accept') ? req.next : '' });
      if (cur && (op === 'done' || op === 'quick' || op === 'accept')) { if (cur.all && !r.all) await l8Ev(db, req, req.lid, 'alldone', { detail: 'همه‌ی مراحل انجام شد؛ آماده‌ی خروج' }); r.all = cur.all; } } catch (e) { console.error('m36 after step', e && e.message); }
  }
  return r; }
/* labStep layer 6 (was lab/employee-order-access.js) */
async function labStep__6(db, req) { const me = await m40Me(db, req);
  if (me && !req._m40in) { if (String(req.op || '') === 'assign') return M40_NO; if (!(await m40Mine(db, me, req.lid))) return M40_NOT; req._m40in = 1; }
  return labStep__5.apply(this, arguments); }
/* labStep layer 7 (was lab/return-to-earlier-stage.js) */
async function labStep(db, req) {
  if (String((req && req.op) || '') === 'goto') { await m36Mig(db); return lb1Goto(db, req); }
  return labStep__6.apply(this, arguments); }
/* layers: lab2 + m23 (lab/134: paused-prosthesis flag) + m40 (lab/148: a plain lab employee reaches only the orders referred to him, without money) */
async function labOrder(db, req, role) {
  const me40 = role === 'lab' ? await m40Me(db, req) : null;
  if (me40 && !(await m40Mine(db, me40, req.lid))) return M40_NOT;
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const p = await getRow(db, l.plan), h = p ? (parse(p.data, {}) || {}).h || {} : {}, pr = p ? parse(p.pros, {}) || {} : {};
  const [steps, files, rets] = await Promise.all([l2Steps(db, l.id), db.prepare('SELECT id, kind, name, size, gz, n, done, by, uid, role, at FROM lab_file WHERE lab=? AND del=0 ORDER BY at').bind(l.id).all(), db.prepare('SELECT * FROM lab_ret WHERE lab=? ORDER BY at DESC').bind(l.id).all()]);
  const r = { ok: true, order: { id: l.id, no: l.no, plan: l.plan, name: l.name, st: l.st, due: l.due, created: l.created, upd: l.upd, data: parse(l.data, {}) || {}, log: parse(l.log, []) || [], age: h.age || '', doc: h.doc || '', ptype: pr.type ? pr2Type(pr) : '', arcMsg: p ? a10LabMsg(p) : [] }, /* arc10 */
    steps, files: files.results, rets: rets.results, me: role === 'lab' ? await l2Me(db, req) : null };
  try { if (r && r.ok && r.order) m23Mark(await m23Paused(db), r.order); } catch (e) { console.error('m23 labOrder', e && e.message); }
  if (me40 && r && r.ok && r.order) { r.order.data = m40Data(r.order.data); r.order.log = m40Log(r.order.log); r.m40 = 1; }
  return r;
}
/* labFile: one definition with its up2 / lab8 / m40 layers in lab/148 */
const ROLE_LBL_S = { staff: 'منشی', doctor: 'پزشک طرح درمان', consultant: 'مشاور', surgery: 'پزشک', lab: 'لابراتوار', manager: 'مدیر' };
/* layers: lab2 + m36 (lab/146: the one-time «QC» / «مجوز خروج» migration runs first for the lab and the manager) + m40 (lab/148: a plain lab employee only reads, names only) */
async function labDefs(db, req, role) {
  const op = String(req.op || 'get');
  const me40 = role === 'lab' ? await m40Me(db, req) : null;
  if (me40 && op !== 'get') return M40_NO;
  if (role === 'lab' || role === 'manager') await m36Mig(db);
  if (op === 'get') { const D = await l2Defs(db); const out = Object.assign({ ok: true }, D); if (role !== 'lab' && role !== 'manager') out.staff = D.staff.filter(s => s.active).map(s => ({ id: s.id, name: s.name }));
    if (me40 && out && out.ok) { for (const k of Object.keys(out)) if (/^(plist|plists|acct|accts|price|prices|inv|ledger|set)$/.test(k)) delete out[k];
      if (Array.isArray(out.staff)) out.staff = out.staff.map(s => ({ id: s.id, name: s.name, active: s.active, depts: s.depts, sup: s.sup, recep: s.recep, designer: s.designer, nw: s.nw })); out.m40 = 1; }
    return out; }
  const me = await l2Me(db, req); if (!(role === 'manager' || (role === 'lab' && me.sup))) return { ok: false, error: 'تعریف‌ها را سرپرست لابراتوار یا مدیر تغییر می‌دهد.' };
  const x = req.x || {}, act = x.active === false || x.active === 0 ? 0 : 1, name = tcut(x.name, 120);
  const D = await l2Defs(db);
  if (op === 'dept') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const fl = {}, F = x.flags || {}; if (F.upload) fl.upload = 1; if (F.single) fl.single = 1; if (F.test) fl.test = 1; { const m26d = tcut(String(F.desc || '').trim(), 300); if (m26d) fl.desc = m26d; } for (const k of ['acceptMin', 'acceptDay', 'doneMin', 'doneDay']) { const v = Math.max(0, Math.min(9999, Number(F[k]) || 0)); if (v) fl[k] = v; }
    let id = Number(x.id) || 0;
    if (id && D.depts.some(d => d.id === id)) await db.batch([db.prepare('UPDATE lab_dept SET name=?, flags=?, active=?, sort=? WHERE id=?').bind(name, JSON.stringify(fl), act, Number(x.sort) || 0, id), db.prepare('UPDATE lab_step SET dname=? WHERE dept=? AND st IN (\'pend\',\'acc\')').bind(name, id)]);
    else { id = Math.max(100, ...D.depts.map(d => d.id)) + 1; await db.prepare('INSERT INTO lab_dept (id,name,flags,active,sort) VALUES (?,?,?,?,?)').bind(id, name, JSON.stringify(fl), act, Number(x.sort) || D.depts.length + 1).run(); }
    await l2bump(db).run(); return { ok: true, id };
  }
  if (op === 'proc') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const steps = (Array.isArray(x.steps) ? x.steps : []).slice(0, 40).map(s => ({ d: Number(s.d), g: Math.max(0, Math.min(20, Number(s.g) || 0)) })).filter(s => D.depts.some(d => d.id === s.d));
    if (!steps.length) return { ok: false, error: 'دست‌کم یک مرحله بگذارید.' };
    let id = Number(x.id) || 0;
    if (id && D.procs.some(p => p.id === id)) await db.prepare('UPDATE lab_proc SET name=?, steps=?, active=? WHERE id=?').bind(name, JSON.stringify(steps), act, id).run();
    else { id = Math.max(1000, ...D.procs.map(p => p.id)) + 1; await db.prepare('INSERT INTO lab_proc (id,name,steps,active) VALUES (?,?,?,?)').bind(id, name, JSON.stringify(steps), act).run(); }
    await l2bump(db).run(); return { ok: true, id };
  }
  if (op === 'wt') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const proc = x.proc && D.procs.some(p => p.id === Number(x.proc)) ? Number(x.proc) : null;
    let id = Number(x.id) || 0;
    if (id && D.wts.some(w => w.id === id)) await db.prepare('UPDATE lab_wt SET name=?, proc=?, active=?, sort=? WHERE id=?').bind(name, proc, act, Number(x.sort) || 0, id).run();
    else { id = Math.max(1000, ...D.wts.map(w => w.id)) + 1; await db.prepare('INSERT INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,?,?)').bind(id, name, proc, act, Number(x.sort) || D.wts.length + 1).run(); }
    await l2bump(db).run(); return { ok: true, id };
  }
  if (op === 'colors') { const c = (Array.isArray(x.colors) ? x.colors : []).map(v => tcut(v, 12)).filter(Boolean).slice(0, 80); await db.batch([kvSet(db, 'l2colors', JSON.stringify(c)), l2bump(db)]); return { ok: true }; }
  return { ok: false, error: 'درخواست نامعتبر' };
}
async function labRet__0(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-90), to = isDay(req.to) ? req.to : tehranDay();
  const { results } = await db.prepare('SELECT * FROM lab_ret WHERE day>=? AND day<=? ORDER BY at DESC LIMIT 1000').bind(from, to).all();
  return { ok: true, from, to, items: results };
}
/* labRet layer 1 (was lab/employee-order-access.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function labRet(db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return labRet__0.apply(this, arguments); }
/* steps of the open orders, for the lab workbench */
async function l2ListSteps(db, items) {
  const ids = items.filter(x => !['done', 'cancel'].includes(x.st)).map(x => x.id), S = {};
  for (let i = 0; i < ids.length; i += 90) { const ch = ids.slice(i, i + 90);
    (await db.prepare(`SELECT id, lab, idx, dept, dname, grp, st, asg, asg_name, acc_by, acc_name, acc_at, done_at, done_name, part, dc FROM lab_step WHERE lab IN (${ch.map(() => '?').join(',')}) ORDER BY idx`).bind(...ch).all()).results.forEach(s => (S[s.lab] = S[s.lab] || []).push(s)); }
  items.forEach(x => { x.steps = S[x.id] || []; });
}

