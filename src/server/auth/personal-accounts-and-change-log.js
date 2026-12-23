/* ---- personal accounts (manager) and the change log ---- */
const USER_ROLES = ['doctor', 'consultant', 'staff', 'surgery', 'lab', 'inventory', 'manager', 'accountant'];
/* userList: single definition in auth/150 (m42) */
/* userSave — one definition, contains layers: base (auth/009) + m36 a switched-off lab employee no longer holds waiting steps (lab/146) + m42 several
   roles per person (auth/150), applied in their old order: m42 roles first, then the base save, then the m36 and m42 after-steps */
async function userSave(db, req) {
  await m42Init(db); const u = (req && req.u) || {}; let roles = null; /* m42 */
  if (Array.isArray(u.roles)) { roles = [...new Set(u.roles.filter(x => USER_ROLES.includes(x)))]; if (!roles.length) return { ok: false, error: 'دست‌کم یک نقش انتخاب کنید.' };
    u.role = roles.includes('lab') ? 'lab' : roles[0]; }
  const r = await (async () => { /* base */
    const u = req.u || {}, name = tcut(String(u.name || '').trim(), 60), role = USER_ROLES.includes(u.role) ? u.role : '', pw = String(u.pw || ''), now = nowIso();
    if (name.length < 2) return { ok: false, error: 'نام را کامل بنویسید.' };
    if (!role) return { ok: false, error: 'نقش را انتخاب کنید.' };
    const old = u.id ? await db.prepare('SELECT * FROM users WHERE id=?').bind(String(u.id)).first() : null;
    if (u.id && !old) return { ok: false, error: 'این کاربر پیدا نشد.' };
    if (!old && !pw) return { ok: false, error: 'برای کاربر تازه رمز بگذارید.' };
    let ph = old ? old.ph : '', pk = old ? old.pk || '' : '';
    if (pw) {
      if (pw.length < 8) return { ok: false, error: 'رمز باید دست‌کم ۸ حرف یا رقم باشد.' };
      const clash = await p7Clash(db, pw, '', old ? old.id : '', false);
      ph = await p7Hash(pw); pk = await p7Tag(pw);
      if (clash) return { ok: false, error: 'این رمز قابل استفاده نیست؛ رمز دیگری انتخاب کنید.' };
    }
    const active = u.active === false || u.active === 0 ? 0 : 1, by = tcut(req.by, 60);
    let labj = old ? old.lab || null : null; if (role === 'lab' && u.lab && typeof u.lab === 'object') { const LD = await l2Defs(db), dep = new Set(LD.depts.map(d => d.id)); labj = JSON.stringify({ depts: (Array.isArray(u.lab.depts) ? u.lab.depts : []).map(Number).filter(x => dep.has(x)).slice(0, 120), sup: u.lab.sup ? 1 : 0, recep: u.lab.recep ? 1 : 0, designer: u.lab.designer ? 1 : 0, nw: u.lab.nw ? 1 : 0 }); } /* lab15 #2: nw = «پذیرش کار تازه» */
    if (active && !ph) return { ok: false, error: 'برای فعال کردن این حساب اول رمز بگذارید.' };
    if (old) await db.prepare('UPDATE users SET name=?, role=?, ph=?, pk=?, active=?, upd=?, by=?, lab=? WHERE id=?').bind(name, role, ph, pk || null, active, now, by, labj, old.id).run();
    else await db.prepare('INSERT INTO users (id,name,role,ph,pk,active,created,upd,by,lab) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(uuid(), name, role, ph, pk, active, now, now, by, labj).run();
    PW_CACHE.clear(); Q_CACHE.clear(); if (role === 'lab' || (old && old.role === 'lab')) await l2bump(db).run();
    return { ok: true };
  })();
  /* m36: an employee who is switched off no longer holds waiting steps */
  try { const u = (req && req.u) || {}; if (r && r.ok && u.id && u.role === 'lab' && (u.active === false || u.active === 0)) {
    const x = await db.prepare(`UPDATE lab_step SET asg=NULL, asg_name=NULL WHERE asg=? AND st='pend' AND lab IN (SELECT id FROM labs WHERE st IN ('new','recv','making','redo'))`).bind(String(u.id)).run();
    if (x.meta && x.meta.changes) await db.batch([lbump(db), bump(db)]); } } catch (e) { console.error('m36 userSave', e && e.message); }
  try { if (r && r.ok && roles) { const row = u.id ? { id: String(u.id) } : await db.prepare('SELECT id FROM users WHERE name=? AND role=? ORDER BY created DESC LIMIT 1').bind(tcut(String(u.name || '').trim(), 60), u.role).first(); /* m42 */
    if (row) { await db.prepare('UPDATE users SET roles=? WHERE id=?').bind(JSON.stringify(roles), row.id).run(); PW_CACHE.clear(); } } } catch (e) { console.error('m42 save', e && e.message); return { ok: false, error: 'نقش‌ها ذخیره نشد. دوباره تلاش کنید.' }; }
  return r;
}
const AUDIT_SKIP = { events: 1, pdfFull: 1, posList: 1, refundList: 1, finXl: 1, finXlForm: 1, arc6Meta: 1, m14Cat: 1, finXlSheet: 1, lab4Pats: 1, lab4Find: 1, labOrder: 1, labRet: 1, mgrReport: 1, invReport: 1, finCatalog: 1, finInvList: 1, finSuggest: 1, finJournal: 1, finTrial: 1, finLedger: 1, finParties: 1, finPayee: 1, finStatements: 1, finDash: 1, finProfit: 1, finTax: 1, finPayroll: 1, finChqoList: 1, finSync: 1, intakeGet: 1, intakeSubmit: 1, rxGet: 1, winback: 1, attMe: 1, attReport: 1, perf: 1, cashDay: 1, accReport: 1, ping: 1, list: 1, get: 1, queue: 1, apptList: 1, prosList: 1, labList: 1, invGet: 1, stats: 1, fileGet: 1, userList: 1, auditList: 1, backup: 1, patient: 1, import: 1 };
/* actions that both show and change something: only these operations ('' = none sent) just show it and are not logged; any other one is */
const AUDIT_READ_OP = { m1Rep: ['', 'drRep', 'drMap', 'ptInfo', 'ptTrash'], inv3: ['', 'list', 'consign', 'assets', 'assetLog', 'kits', 'kitlog', 'gen', 'chart', 'loans'], invCat: ['', 'list'], hlReturn: ['info'], rcmJoint: ['find', 'bal'],
  td1Reshare: ['', 'dry'], finXlWork: ['', 'list'], finBudget: [''], fxNote: ['', 'list'], fxFile: ['next'] };
/* auditLog — one definition, contains layers: base change log (auth/009) + lab8 lab rows (lab/094: lab5 reads are not logged; lab actions of the
   lab / manager carry the person and the step and skip the base row) */
async function auditLog__0(db, req, out) {
  if (req && req._role) { /* lab8 (lab/094) */
    const a = req.action, lab = req._role === 'lab' || req._role === 'manager';
    if (a === 'lab5' && L8_RO[String(req.op || '')]) return;
    if (lab && (a === 'lab5' || a === 'labStep' || a === 'labStart' || a === 'lab4New' || a === 'labSet' || (a === 'labFile' && ['begin', 'del'].includes(req.op)) || (a === 'labDefs' && (req.op || 'get') !== 'get'))) {
      if (!out || out.ok === false || out.same || out.stale) return;
      const w = await l8Who(db, req), s = {}, put = (k, v) => { if (v !== undefined && v !== null && v !== '') s[k] = v; };
      put('op', tcut(req.op, 20)); put('st', tcut(req.st, 20));
      if (req.sid) { const st = await db.prepare('SELECT dname, idx FROM lab_step WHERE id=?').bind(String(req.sid)).first(); put('step', st ? st.dname : ''); put('stepNo', st ? st.idx + 1 : ''); }
      put('note', tcut(req.text || req.note || req.reason, 80)); put('uid', tcut(req.uid, 40)); put('dept', tcut(req.dept, 10)); put('box', tcut(req.box, 10)); put('file', a === 'labFile' ? tcut(req.name, 60) : '');
      if (req.x && req.x.name) put('name', tcut(req.x.name, 60)); if (req.order && typeof req.order === 'object') put('teeth', (req.order.teeth || []).length); if (req.wt) put('wt', tcut(req.wt, 10)); if (req.from !== undefined && req.from !== '') put('from', tcut(req.from, 4));
      const target = tcut(req.lid || req.id || req.fid || (out && out.id) || '', 60);
      await db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), tcut(w.name, 60), req._role, tcut(a, 30), target, JSON.stringify(s).slice(0, 700), tcut(req._ip, 60)).run();
      return;
    }
  }
  if (!req || !req._role || AUDIT_SKIP[req.action] || (AUDIT_READ_OP[req.action] || []).includes(String(req.op || '')) || (req.action === 'invPo' && !['new', 'cancel'].includes(req.op)) || (req.action === 'invFin' && req.op !== 'costSave') || (req.action === 'labFile' && !['begin', 'del'].includes(req.op)) || (req.action === 'labDefs' && (req.op || 'get') === 'get') || (req.action === 'm54Close' && req.op === 'check') || (req.action === 'settings' && !(req.settings && typeof req.settings === 'object'))) return;
  if (!out || out.ok === false || out.same || out.stale) return;
  const s = {}, put = (k, v) => { if (v !== undefined && v !== null && v !== '') s[k] = v; };
  ['stage', 'st', 'type', 'n', 'rep', 'kind', 'undo', 'next', 'note', 'actual', 'planned', 'finish', 'doc'].forEach(k => put(k, typeof req[k] === 'string' ? req[k].slice(0, 80) : req[k]));
  if (req.pay && typeof req.pay === 'object') put('pay', { kind: req.pay.kind, part: req.pay.part, amount: req.pay.amount, due: req.pay.due });
  if (req.appt && typeof req.appt === 'object') put('appt', { name: tcut(req.appt.name, 40), day: req.appt.day, time: req.appt.time, kind: req.appt.kind });
  if (Array.isArray(req.pays)) put('pays', { n: req.pays.length, sum: req.pays.reduce((a, p) => a + (Number(p && p.amount) || 0), 0) });
  if (req.patient && typeof req.patient === 'object') put('patient', tcut(req.patient.name, 60));
  if (req.record && req.record.data && req.record.data.h) put('patient', tcut(req.record.data.h.name, 60));
  if (req.order && typeof req.order === 'object') put('teeth', (req.order.teeth || []).length);
  if (/^inv[A-Z]/.test(String(req.action))) { put('price', req.price); put('invNo', tcut(req.inv, 40)); put('day', req.day); put('sup', tcut(req.sup, 60));
    if (req.r && typeof req.r === 'object') put('recv', { sup: tcut(req.r.sup, 60), inv: tcut(req.r.inv, 40), day: req.r.day, po: tcut(req.r.po, 60), lines: Array.isArray(req.r.lines) ? req.r.lines.length : 0, total: out && out.total });
    if (req.c && typeof req.c === 'object') put('count', { lines: Array.isArray(req.c.lines) ? req.c.lines.length : 0, diff: out && out.diff });
    if (req.po && typeof req.po === 'object') put('po', { sup: tcut(req.po.sup, 60), lines: Array.isArray(req.po.lines) ? req.po.lines.length : 0, no: out && out.no }); if (req.op) put('op', tcut(req.op, 20));
    if (req.s && typeof req.s === 'object') put('supName', tcut(req.s.name, 60)); if (Array.isArray(req.rows)) put('rows', req.rows.length); }
  if (req.action === 'm1Rep') put('op', tcut(req.op, 20)); /* deleting / restoring a file, the drug code, the mapping table */
  if (req.action === 'lab5') { put('op', tcut(req.op, 20)); if (req.lid) put('lid', tcut(req.lid, 60)); if (req.reason) put('reason', tcut(req.reason, 80)); if (req.amount) put('amount', tcut(req.amount, 20)); if (req.x && req.x.name) put('name', tcut(req.x.name, 60)); }
  if (req.file && typeof req.file === 'object') put('file', { kind: req.file.kind, name: tcut(req.file.name, 60) });
  if (req.settings && typeof req.settings === 'object') put('settings', Object.keys(req.settings).slice(0, 20));
  if (req.action === 'm43Apply') { put('note', tcut(out.note, 200)); put('from', isDay(req.from) ? req.from : ''); put('to', isDay(req.to) ? req.to : ''); put('n', out.changed); } /* the mass re-pricing: count and totals before / after */
  if (req.action === 'finInvSave' && out) { put('total', { from: out.was, to: out.total }); put('net', { from: out.wasNet, to: out.net }); put('day', req.inv && req.inv.day); } /* audit2 #4 (+ review: what the patient owes): the invoice total and net before (null: new) and after */
  if (req.action === 'surgSave' && out && out[SG_OUT]) { put('actual', out[SG_OUT].actual); if (out[SG_OUT].est) put('est', 1); } /* audit2 M1 review: the surgery cost the server stored, not the tablet's */
  if (['m50PayMode', 'pl10Brand', 'q7Plan'].includes(req.action) || (req.action === 'queueUpdate' && out.type)) put('total', { from: out.was, to: out.total }); /* fa1 J: the plan total before and after */ if (req.action === 'q7Plan' && out.q7old) put('q7old', 1); /* L-old-plan-choice: the amounts came from reception's page */
  if (out && out.pay && typeof out.pay === 'object') put('payRow', out.pay);
  if (req.u && typeof req.u === 'object') put('user', { name: tcut(req.u.name, 40), role: req.u.role, active: req.u.active, pw: req.u.pw ? 'تغییر کرد' : undefined });
  const target = tcut(req.id || req.lid || req.aid || req.pid || req.fid || (req.record && req.record.id) || (out && out.id) || '', 60);
  if (Math.random() < 0.01) await db.prepare('DELETE FROM audit WHERE at < ?').bind(new Date(Date.now() - 400 * 864e5).toISOString()).run();
  await db.prepare('INSERT INTO audit (at,user,role,action,target,info,ip) VALUES (?,?,?,?,?,?,?)').bind(nowIso(), req._user ? req._user.name : '', req._role, tcut(req.action, 30), target, JSON.stringify(s).slice(0, 700), tcut(req._ip, 60)).run();
}
/* auditLog layer 1 (was auth/record-author-stamp.js) */
function auditLog(db, req, out) { return auditLog__0.call(this, whoDb(db, req), req, out); }
async function auditList__0(db, req) {
  const lim = Math.min(500, Math.max(20, Number(req.limit) || 200)), w = [], a = [];
  if (isDay(req.from)) { w.push('a.at >= ?'); a.push(tehStart(req.from)); }
  if (isDay(req.to)) { w.push('a.at < ?'); a.push(tehStart(addDays(1, req.to))); }
  if (req.user) { w.push('a.user = ?'); a.push(tcut(req.user, 60)); }
  if (req.act) { w.push('a.action = ?'); a.push(tcut(req.act, 30)); }
  if (req.before) { w.push('a.n < ?'); a.push(Number(req.before) || 0); }
  const { results } = await db.prepare(`SELECT a.*, COALESCE(p.name, l.name, ap.name, pp.name, fp.name, '') AS pname FROM audit a LEFT JOIN plans p ON p.id=a.target LEFT JOIN labs l ON l.id=a.target LEFT JOIN appts ap ON ap.id=a.target LEFT JOIN pays py ON py.id=a.target LEFT JOIN plans pp ON pp.id=py.plan LEFT JOIN files f ON f.id=a.target LEFT JOIN plans fp ON fp.id=f.plan ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.n DESC LIMIT ${lim}`).bind(...a).all();
  return { ok: true, items: results };
}
/* auditList layer 1 (was auth/record-author-stamp.js) */
async function auditList(db, req) { const r = await auditList__0.apply(this, arguments);
  try { if (r && r.ok && Array.isArray(r.items)) r.items.forEach(a => { const t = whoTxt(a.wrec); if (t) { a.who = t; a.wk = (parse(a.wrec, {}) || {}).k || ''; } }); } catch (e) { }
  return r; }
/* prosMap — one definition, contains layers: base (auth/009) + fix7c W8 no prosthesis case for a patient without surgery (prosthesis/066) */
async function prosMap(db, req) {
  const o = await getRow(db, req.id);
  if (o && !o.pros && !f7cCanPros(o)) return { ok: false, error: F7C_NOSURG }; /* fix7c W8 */
  if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const src = req.map && typeof req.map === 'object' && !Array.isArray(req.map) ? req.map : {}, m = {};
  Object.keys(src).slice(0, 40).forEach(k => { if (/^[UL][RL][1-8]$/.test(k) && (src[k] === 'a' || src[k] === 'p')) m[k] = src[k]; });
  const pr = parse(o.pros, null) || { log: [], stage: 'heal', at: nowIso() };
  pr.map = m; pr.mapNote = tcut(req.note, 300); pr.mapBy = tcut(req.by, 60); pr.mapAt = nowIso();
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db)]);
  return { ok: true, pros: pr };
}
/* cleanOrder — one definition, contains layers: base (auth/009) + lab8 work-order sheet fields implant / ctype / cmat (lab/082) */
function cleanOrder(x) {
  x = x || {}; const t = (v, n) => tcut(v, n);
  const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(v), teeth = (Array.isArray(x.teeth) ? x.teeth : []).slice(0, 32).map(v => t(v, 4)).filter(TK);
  const d = { for: PR2_FOR.includes(x.for) ? x.for : 'tryin', meth: Object.prototype.hasOwnProperty.call(PR2_METH, x.meth) ? x.meth : '', teeth, pon: (Array.isArray(x.pon) ? x.pon : []).slice(0, 32).map(v => t(v, 4)).filter(v => TK(v) && teeth.includes(v)), type: t(x.type, 40), mat: t(x.mat, 40), abut: t(x.abut, 40), ret: t(x.ret, 20),
    shade: t(x.shade, 20), sys: t(x.sys, 120), doc: t(x.doc, 80), note: t(x.note, 1000), by: t(x.by, 60), txt: t(x.txt, 1000), file: l6Q(x.file).slice(0, 30), tbrand: l6TB(x.tbrand) };
  /* lab15 #9 (owner, 2026-12-13): «جدا کردن دندان‌ها» — 2 to 8 groups of the order's teeth, each started with its own work type and stages (lab/036 parts) */
  if (Array.isArray(x.split)) { const seen = new Set(), g = x.split.slice(0, 8).map((p, i) => ({ label: t((p && p.label) || ('گروه ' + (i + 1)), 40), teeth: (Array.isArray(p && p.teeth) ? p.teeth : []).map(v => t(v, 4)).filter(v => teeth.includes(v) && !seen.has(v) && seen.add(v)) })).filter(p => p.teeth.length); if (g.length >= 2) d.split = g; }
  const f = l8OrdF(x); if (f.implant.length) d.implant = f.implant[0]; if (f.ctype.length) d.ctype = f.ctype; if (f.cmat.length) d.cmat = f.cmat; /* lab8 */
  return d;
}
async function labNew__0(db, req) {
  const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  const d = cleanOrder(req.order);
  if (!(req.order && req.order.m47) && !d.teeth.length && !d.note) return { ok: false, error: 'دندان‌ها یا توضیح سفارش را مشخص کنید.' };
  const due = isDay(req.due) ? req.due : addDays(10), now = nowIso(), id = tcut(req.lid, 60) || uuid();
  { const ex = await db.prepare('SELECT plan FROM labs WHERE id=?').bind(id).first(); if (ex) return ex.plan === o.id ? { ok: true, id, dup: true } : { ok: false, error: 'شناسه‌ی سفارش تکراری است؛ دوباره ثبت کنید.' }; }
  const pr = parse(o.pros, null) || { log: [], type: pr2TypeOf(o) }; pr.log = pr.log || []; pr.type = pr2Type(pr);
  if (!(req.order && req.order.m47)) { const M4 = pr.map || {}, K4 = Object.keys(M4); if (!K4.some(k => M4[k] === 'a')) return { ok: false, error: 'اول «پایه و پونتیک» را روی چارت دندان تعیین کنید.' }; if (d.teeth.some(k => !K4.includes(k))) return { ok: false, error: 'دندان‌های سفارش باید از پایه‌ها و پونتیک‌های تعیین‌شده باشند.' }; }
  if (pr.stage === 'pause' || pr.stage === 'fail') return { ok: false, error: pr.stage === 'pause' ? 'درمان پروتز متوقف است؛ اول «ادامه‌ی درمان» را بزنید.' : 'شکست ایمپلنت ثبت شده؛ سفارش لابراتوار بعد از کاشت دوباره.' };
  { const im = pr.imp || {}; if (!d.meth && im.meth) d.meth = im.meth; if (!d.shade && im.shade) d.shade = im.shade; if (!d.abut && im.abut) d.abut = im.abut; if (!d.ret && im.ret) d.ret = im.ret; }
  if (pr.after && pr.redo && pr.redo[pr.after] && d.for === pr.after) { d.redo = pr.redo[pr.after]; d.redoFor = pr.after; }
  delete pr.wait;
  const pv = pr.stage; pr.stage = 'lab'; pr.at = now; m61Up(pr, pv); pr.log.push({ k: 'lab', at: now, by: d.by, note: 'سفارش لابراتوار ثبت شد' });
  await db.batch([db.prepare('INSERT OR IGNORE INTO labs (id,plan,name,st,data,due,created,upd,log,no) VALUES (?,?,?,?,?,?,?,?,?,' + m33NoNext('labs') + ')')
    .bind(id, o.id, o.name || '', 'new', JSON.stringify(d), due, now, now, JSON.stringify([{ st: 'new', at: now, by: d.by, note: d.note ? 'ثبت سفارش' : '' }])),
    db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id), bump(db), lbump(db)]);
  try { await l3Init(db); await db.prepare('UPDATE plans SET pref=NULL WHERE id=?').bind(o.id).run(); } catch (e) { }
  return { ok: true, id };
}
/* labNew layer 1 (was prosthesis/prosthesis-lab-flow.js) */
/* W8 + A2 + A6 + W9: lab orders */
async function labNew__1(db, req) {
  const o = await getRow(db, req.id); if (!o) return labNew__0.apply(this, arguments);
  const pr = parse(o.pros, null), d = cleanOrder(req.order);
  if (!pr || !pr.stage) { if (!f7cCanPros(o)) return { ok: false, error: F7C_NOSURG }; if (d.for === 'tmp') return { ok: false, error: f7cForErr({ stage: '' }, 'tmp') }; return labNew__0.apply(this, arguments); }
  if (!['pause', 'fail'].includes(pr.stage)) { const e = f7cForErr(pr, d.for); if (e) return { ok: false, error: e }; }
  if (d.for !== 'tmp' || ['pause', 'fail'].includes(pr.stage)) return labNew__0.apply(this, arguments);
  const r = await labNew__0.apply(this, arguments); if (!r || !r.ok || r.dup) return r;
  /* a temporary does not start the final prosthesis: the stage stays */
  const o2 = await getRow(db, o.id), p2 = parse(o2.pros, null) || {}; p2.stage = pr.stage; p2.at = pr.at; p2.tmpLab = r.id; if (pr.after) p2.after = pr.after; else delete p2.after;
  const lg = p2.log || []; if (lg.length && lg[lg.length - 1].k === 'lab') Object.assign(lg[lg.length - 1], { k: pr.stage, note: 'سفارش پروتز موقت به لابراتوار' });
  await db.batch([db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p2), o.id), bump(db)]);
  return r;
}
/* labNew layer 2 (was lab/084-the-clinic-side-labnew-prossess-with.js) */
async function labNew__2(db, req) {
  if (req && req.order && typeof req.order === 'object') { const e = l8OrdErr(req.order); if (e) return { ok: false, error: e }; }
  const r = await labNew__1.apply(this, arguments);
  if (r && r.ok && !r.dup) await l8Ev(db, req, r.id, 'reg', { detail: 'ثبت سفارش از کلینیک' + (req.order && req.order.for ? ' · ' + ({ tryin: 'رزین پیچ‌شونده', rabt: 'رزین اباتمنت', deliv: 'کار نهایی', abut: 'اباتمنت' }[req.order.for] || '') : '') });
  return r; }
/* labNew layer 3 (was plans/root-price-group.js) */
async function labNew__3(db, req) {
  try { if (req && req.action === 'labNew' && !req.dup2) { const o = await getRow(db, String(req.id || '')); if (o) { const f = cleanOrder(req.order).for, lid = tcut(req.lid, 60);
    const ex = (await m22OpenLabs(db, o.id)).find(l => l.id !== lid && ((parse(l.data, {}) || {}).for || 'tryin') === f);
    if (ex) return { ok: false, dup2: 1, error: 'DUP2|' + (ex.no || '') + '|برای این بیمار یک سفارش بازِ همین مرحله (شماره‌ی ' + (ex.no || '') + ') در لابراتوار هست. اگر واقعاً سفارش دیگری لازم است دوباره تأیید کنید؛ وگرنه همان سفارش را ویرایش یا «اصلاح» کنید.' }; } } } catch (e) { console.error('m22 labNew', e && e.message); }
  return labNew__2.apply(this, arguments);
}
/* labNew layer 4 (was lab/prosthesis-pause-flag.js) */
async function labNew__4(db, req) { if (req && req.action === 'labNew') { const e = m23DuePast(req); if (e) return e; } return labNew__3.apply(this, arguments); }
/* labNew layer 5 (was prosthesis/160-m47a-prosthesis-session-opens-the-work.js) */
async function labNew__5(db, req) { try { if (req && req.action && req.order && typeof req.order === 'object') if (!req.order.m58) delete req.order.m47; } catch (e) { } return labNew__4.apply(this, arguments); }
/* labNew layer 6 (was lab/178-m58b-the-lab-order-from-the.js) */
async function labNew__6(db, req) {
  try { const ord = req && req.action === 'labNew' && req.order && typeof req.order === 'object' && req.order.m58 ? req.order : null;
    if (ord) { ord.m47 = 1; if (!isDay(req.due)) delete req.due;
      const o = await getRow(db, String(req.id || '')), pr = o ? parse(o.pros, null) : null;
      if (pr && pr.stage && !['pause', 'fail'].includes(pr.stage)) {
        const t = pr2Type(pr);
        if (!String(ord.for || '')) { const c = (F7C_FOR[t] || F7C_FOR.fix).concat(['tmp']).find(f => !f7cForErr(pr, f)); if (c) ord.for = c; }
        const TK = v => /^([UL][RL][1-8]|[1-4][1-8])$/.test(String(v));
        if (!(Array.isArray(ord.teeth) ? ord.teeth : []).some(TK) && pr.map && typeof pr.map === 'object') { const M = pk4Pt(pr.map); ord.teeth = Object.keys(M); ord.pon = Object.keys(M).filter(k => M[k] === 'p'); }
      }
    }
  } catch (e) { console.error('m58b labNew', e && e.message); }
  return labNew__5.apply(this, arguments); }
/* labNew layer 7 (was prosthesis/continue-treatment-stage.js) */
async function labNew(db, req) { try { if (req && req.action === 'labNew') { const o = await getRow(db, String(req.id || '')), pr = o ? parse(o.pros, null) : null; if (pr && pr.hold) return { ok: false, error: 'این بیمار منتظر معاینه‌ی جراح است؛ بعد از نظر جراح سفارش بدهید.' }; } } catch (e) { } return labNew__6.apply(this, arguments); }
async function labSet__0(db, req, role) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  if (!l) return { ok: false, error: 'این سفارش پیدا نشد.' };
  const st = LAB_ST.includes(req.st) ? req.st : '';
  const LABOK = { recv: 1, making: 1, ready: 1 }, CLINOK = { redo: 1, done: 1, cancel: 1, new: 1 };
  if (st && (role === 'lab' ? !LABOK[st] : !CLINOK[st])) return { ok: false, error: 'این تغییر وضعیت برای شما مجاز نیست.' };
  if (role === 'lab' && (l.st === 'done' || l.st === 'cancel')) return { ok: false, error: 'این سفارش بسته شده است.' };
  const changed = !!st && st !== l.st;
  const note = tcut(req.note, 500);
  if (!st && !note) return { ok: true };
  if (role === 'lab' && (st === 'recv' || st === 'making')) return { ok: false, error: 'برای شروع کار از «دریافت و شروع کار» استفاده کنید.' };
  if (role === 'lab' && st === 'ready' && l.st !== 'making') return { ok: false, error: 'این کار در حال ساخت نیست؛ برای کار برگشتی اول «دریافت و شروع کار» را بزنید.' }; /* sec8 L3 */
  if (role === 'lab' && st === 'ready') { const S = await l2Steps(db, l.id), me = await l2Me(db, req); if (!S.length) return { ok: false, error: 'اول «دریافت و شروع کار» را بزنید.' }; if (!me.recep && !me.sup) return { ok: false, error: 'ارسال با حساب پذیرش یا سرپرست لابراتوار است.' }; if (!S.every(l2Done) && !me.sup) return { ok: false, error: 'همه‌ی مراحل ساخت هنوز انجام نشده است.' }; }
  if (st === 'redo' && role !== 'lab' && changed) { await (await l2Ret(db, l, 'client_return', await l2Steps(db, l.id), null, note, req.by)).run(); }
  const now = nowIso(), log = parse(l.log, []);
  log.push({ st: st || '', at: now, by: tcut(req.by, 60) || (role === 'lab' ? 'لابراتوار' : ''), note, lab: role === 'lab' ? 1 : 0 });
  const ops = [db.prepare('UPDATE labs SET st=?, upd=?, log=?, due=? WHERE id=?').bind(st || l.st, now, JSON.stringify(log.slice(-80)), (role !== 'lab' && isDay(req.due)) ? req.due : l.due, l.id), lbump(db), bump(db)];
  const o = await getRow(db, l.plan);
  if (o && changed && (o.pros || role !== 'lab')) {
    const pr = parse(o.pros, null) || { log: [] }; pr.log = pr.log || [];
    if (pr.stage === 'done' || pr.stage === 'fail') { await db.batch(ops); return { ok: true }; }
    const lf = (parse(l.data, {}) || {}).for; const to = st === 'ready' ? (lf === 'abut' ? 'rabt' : PR2_FOR.includes(lf) ? lf : 'tryin') : st === 'redo' ? 'lab' : '';
    if (pr.stage === 'pause') { if (st === 'ready') { pr.prev = to; ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); } await db.batch(ops); return { ok: true }; }
    if (st === 'redo' && role !== 'lab' && PR2_TEST.includes(pr.stage)) { pr.redo = pr.redo || {}; const rn = (Number(pr.redo[pr.stage]) || 0) + 1; pr.redo[pr.stage] = rn; pr.after = pr.stage; const ld = parse(l.data, {}) || {}; ld.redo = rn; ld.redoFor = pr.stage; ld.for = ld.for === 'abut' ? 'abut' : pr.stage; if (note) ld.redoNote = note; ops.push(db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(ld), l.id)); }
    if (st === 'ready') delete pr.after; if (to) delete pr.wait;
    if (to && pr.stage !== to) { const pv = pr.stage; pr.stage = to; pr.at = now; m61Up(pr, pv); pr.log.push({ k: to, at: now, by: role === 'lab' ? 'لابراتوار' : tcut(req.by, 60), note: st === 'ready' ? 'کار از لابراتوار آماده شد' : 'برگشت به لابراتوار برای اصلاح' }); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
    if (st === 'ready' && !(await db.prepare(`SELECT id FROM tasks WHERE plan=? AND kind='labready' AND done=0`).bind(o.id).first())) ops.push(taskIns(db, o, 'labready', tehranDay(), 'کار لابراتوار آماده است|' + (PR2_AK[to] || 'tryin') + '|' + to));
  }
  await db.batch(ops);
  return { ok: true };
}
/* labSet layer 1 (was prosthesis/prosthesis-lab-flow.js) */
/* A2 temporary, A4 the lab's own work, A5 return / cancel, B2 next piece while a test decision is pending, W9 off-path stage */
async function labSet__1(db, req, role) {
  const l = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  if (!l || !l.plan) return labSet__0.apply(this, arguments);
  const d = parse(l.data, {}) || {}, o0 = await getRow(db, l.plan), p0s = o0 ? o0.pros : null, p0 = parse(p0s, null), t0 = nowIso();
  const st = LAB_ST.includes(req.st) ? req.st : '', changed = !!st && st !== l.st;
  const r = await labSet__0.apply(this, arguments);
  if (!r || r.ok === false || !changed || !o0) return r;
  const o1 = await getRow(db, l.plan), p1 = parse(o1 && o1.pros, null), ops = [];
  if (d.byLab) { /* the lab's own work never moves the clinic's prosthesis */
    if ((o1.pros || null) !== (p0s || null)) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(p0s || null, l.plan));
    ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='labready' AND done=0 AND created>=?`).bind(l.plan, t0));
  } else if (d.for === 'tmp') { /* the temporary keeps the stage; its «ready» asks for the temporary delivery */
    if (p0 && p1) { const q = p0; q.log = (p1.log || []).filter(g => !(g.at >= t0 && g.k !== q.stage)).concat(st === 'ready' ? [{ k: q.stage, at: nowIso(), by: role === 'lab' ? 'لابراتوار' : tcut(req.by, 60), note: 'پروتز موقت از لابراتوار آماده شد' }] : []).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(q), l.plan)); }
    if (st === 'ready' && p0 && F7C_EARLY.includes(p0.stage)) ops.push(db.prepare(`UPDATE tasks SET info=? WHERE plan=? AND kind='labready' AND done=0`).bind('کار لابراتوار آماده است (پروتز موقت)|deliv|tmpx', l.plan));
    else ops.push(db.prepare(`DELETE FROM tasks WHERE plan=? AND kind='labready' AND done=0 AND created>=?`).bind(l.plan, t0));
  } else {
    if (role !== 'lab' && (st === 'redo' || st === 'cancel') && !(await db.prepare(`SELECT id FROM labs WHERE plan=? AND st='ready' LIMIT 1`).bind(l.plan).first()))
      ops.push(closeTasks(db, l.plan, ['labready'], st === 'redo' ? 'برگشت به لابراتوار برای اصلاح' : 'سفارش لابراتوار لغو شد'));
    if (p1 && st === 'ready') {
      let ch = false;
      if (p0 && p0.wait && PR2_TEST.includes(p0.stage) && p1.stage !== p0.stage) { p1.pend = { lid: l.id, to: p1.stage }; p1.stage = p0.stage; p1.at = p0.at; p1.wait = p0.wait; p1.log = (p1.log || []).concat([{ k: p0.stage, at: nowIso(), by: 'لابراتوار', note: 'کار بعدی (' + pr2L(p1.pend.to) + ') آماده شد؛ بعد از ثبت نتیجه‌ی تست' }]).slice(-80); ch = true; }
      if (PR2_TEST.includes(p1.stage) && !pr2Path(pr2Type(p1)).includes(p1.stage)) { const was = p1.stage; p1.stage = 'tryin'; p1.log = (p1.log || []).concat([{ k: 'tryin', at: nowIso(), by: 'لابراتوار', note: 'مرحله‌ی «' + pr2L(was) + '» در مسیر «' + PR2_TL[pr2Type(p1)] + '» نیست؛ تست رزین' }]).slice(-80); ch = true; }
      if (ch) ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(p1), l.plan));
    }
  }
  if (ops.length) { ops.push(bump(db)); await db.batch(ops); }
  return r;
}
/* labSet layer 2 (was lab/087-lab-steps-start-status-files-the.js) */
async function labSet__2(db, req, role) {
  const l0 = await db.prepare('SELECT st FROM labs WHERE id=?').bind(String(req.lid || '')).first();
  const r = await labSet__1.apply(this, arguments);
  if (r && r.ok && l0 && req.st && req.st !== l0.st) { const A = { ready: 'send', redo: 'clientRedo', done: 'deliv', cancel: 'cancel', new: 'reopenClin' }[req.st]; if (A) await l8Ev(db, req, req.lid, A, { detail: tcut(req.note, 300) }); }
  return r; }
/* labSet layer 3 (was plans/root-price-group.js) */
async function labSet__3(db, req, role) {
  let l0 = null; try { l0 = await db.prepare('SELECT id, plan, st, data FROM labs WHERE id=?').bind(String((req && req.lid) || '')).first(); } catch (e) { }
  const r = await labSet__2.apply(this, arguments);
  try { if (r && r.ok && l0 && l0.plan && role !== 'lab' && req.st && req.st !== l0.st && (req.st === 'cancel' || req.st === 'new')) {
    const o = await getRow(db, l0.plan), pr = o ? parse(o.pros, null) : null;
    if (o && pr && pr.stage && !['done', 'fail', 'pause'].includes(pr.stage)) { const now = nowIso(), by = tcut(req.by, 60) || '', ops = [];
      if (req.st === 'new' && l0.st === 'ready') { /* the work went back to the lab: the patient is not waiting for a try-in any more */
        const lf = (parse(l0.data, {}) || {}).for, to = lf === 'abut' ? 'rabt' : PR2_FOR.includes(lf) ? lf : 'tryin';
        if (pr.stage === to) { pr.after = to; pr.stage = 'lab'; pr.at = now; delete pr.wait; pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by, note: 'سفارش آماده به لابراتوار برگشت؛ نوبت تست لازم نیست' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id)); }
        if (!(await m22OpenLabs(db, o.id)).some(x => x.st === 'ready')) ops.push(closeTasks(db, o.id, ['labready'], 'سفارش به لابراتوار برگشت'));
      }
      if (req.st === 'cancel' && pr.stage === 'lab' && !(await m22OpenLabs(db, o.id)).length) { /* nothing is being made: the doctor has to order again */
        pr.log = (pr.log || []).concat([{ k: 'lab', at: now, by, note: 'سفارش لابراتوار لغو شد؛ سفارش تازه لازم است' }]).slice(-80); ops.push(db.prepare('UPDATE plans SET pros=? WHERE id=?').bind(JSON.stringify(pr), o.id));
      }
      if (ops.length) { ops.push(bump(db)); await db.batch(ops); } } } } catch (e) { console.error('m22 labSet', e && e.message); }
  return r;
}
/* labSet layer 4 (was lab/prosthesis-pause-flag.js) */
/* (2) + (3) on labSet */
async function labSet__4(db, req, role) {
  if (req && role !== 'lab') { let l0 = null; try { l0 = await db.prepare('SELECT * FROM labs WHERE id=?').bind(String(req.lid || '')).first(); } catch (e) { }
    if (l0 && isDay(req.due) && req.due !== l0.due) { const e = m23DuePast(req); if (e) return e; }
    if (l0 && req.st === 'redo' && (l0.st === 'new' || l0.st === 'recv') && !(await l2Steps(db, l0.id)).length) { /* the lab has not touched it: edit, not a return */
      const note = tcut(req.note, 500), now = nowIso(), by = tcut(req.by, 60) || '', d = parse(l0.data, {}) || {}, log = parse(l0.log, []) || [];
      if (!note) return { ok: false, error: 'بنویسید چه اصلاحی لازم است.' };
      d.note = tcut((d.note ? d.note + '\n' : '') + 'اصلاح: ' + note, 1000);
      d.edits = (Number(d.edits) || 0) + 1; d.editLog = (d.editLog || []).concat([{ at: now, by, ch: [{ k: 'note', l: 'اصلاح پیش از شروع لابراتوار', o: '', n: note }] }]).slice(-30);
      log.push({ st: '', at: now, by, note: 'اصلاح سفارش پیش از شروع لابراتوار (برگشتی نیست): ' + note, lab: 0 });
      await db.batch([db.prepare('UPDATE labs SET data=?, log=?, upd=?, due=? WHERE id=?').bind(JSON.stringify(d), JSON.stringify(log.slice(-80)), now, isDay(req.due) ? req.due : l0.due, l0.id), lbump(db), bump(db)]);
      req.st = ''; req.note = 'اصلاح پیش از شروع لابراتوار: ' + note;
      return { ok: true, edit0: 1 }; } }
  return labSet__3.apply(this, arguments);
}
/* labSet layer 5 (was lab/referral-flow.js) */
async function labSet__5(db, req, role) {
  const r = await labSet__4.apply(this, arguments);
  if (r && r.ok && role === 'lab' && req && req.st === 'ready') { try { const me = await l2Me(db, req); await db.prepare(`UPDATE lab_step SET done_by=?, done_name=?, done_at=? WHERE lab=? AND done_by='system' AND st='done' AND note='بدون پذیرش'`).bind(me.id || 'shared', me.name || 'لابراتوار', nowIso(), String(req.lid || '')).run(); } catch (e) { } }
  return r; }
/* labSet layer 6 (was lab/employee-order-access.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function labSet(db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return labSet__5.apply(this, arguments); }
/* labList — one definition, contains layers: base (auth/009) + pk3 notes for the lab (lab/117) + m23 paused-prosthesis flag (lab/134) + m36
   migration and remembered work types (lab/146), applied in their old order. A «same» answer skips pk3 and m23 but still gets m36, as before. */
async function labList(db, ver, role) {
  if (role === 'lab') await m36Mig(db); /* m36 */
  const v = (await kvGet(db, 'lver')) || '0';
  let r;
  if (ver && String(ver) === v) r = { ok: true, same: true, ver: v };
  else {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { results } = await db.prepare(`SELECT l.*, p.data AS pdata, p.pros AS ppros, (SELECT COUNT(*) FROM lab_file f WHERE f.lab=l.id AND f.del=0 AND f.done=1) AS nf FROM labs l LEFT JOIN plans p ON p.id=l.plan WHERE l.st NOT IN ('done','cancel') OR l.upd>=? ORDER BY l.due`).bind(since).all();
    const items = results.map(r => { const h = parse(r.pdata, {}).h || {}; return { id: r.id, plan: r.plan, name: r.name, st: r.st, due: r.due, created: r.created, upd: r.upd, data: parse(r.data, {}), log: parse(r.log, []),
      no: r.no || null, nf: r.nf || 0, ptype: r.ppros ? pr2Type(parse(r.ppros, {})) : '', age: h.age || '', doc: h.doc || '', phone: (role === 'lab' || role === 'manager') ? '' : (h.phone || '') }; });
    if (role === 'lab') await l2ListSteps(db, items);
    r = { ok: true, ver: v, items };
  }
  try { if (role === 'lab' && r && r.ok && !r.same && Array.isArray(r.items) && r.items.length) await pk3Attach(db, r.items); } catch (e) { console.error('pk3 labList', e && e.message); } /* pk3 */
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const S = await m23Paused(db); r.items.forEach(x => m23Mark(S, x)); } } catch (e) { console.error('m23 labList', e && e.message); } /* m23 */
  if (r && r.ok && role === 'lab') { try { r.m36 = { stwt: parse(await kvGet(db, 'm36:stwt'), {}) || {} }; } catch (e) { } } /* m36 */
  return r;
}
/* prosList — one definition, contains layers: base (auth/009) + fix7c drops lost prosthesis-only patients (prosthesis/066) + m22 the assigned
   prosthesis doctor (plans/133) + m61a the surgeon hold (prosthesis/181), applied in their old order */
async function prosList(db) {
  const { results } = await db.prepare(`SELECT id, name, data, pros, surg FROM plans WHERE pros IS NOT NULL AND pros<>'' AND NOT (json_valid(pros) AND json_extract(pros,'$.stage')='done' AND json_extract(pros,'$.repair') IS NULL AND COALESCE(json_extract(pros,'$.at'),'')<?)`).bind(new Date(Date.now() - 14 * 864e5).toISOString()).all(); /* perf2 */
  const open = await db.prepare(`SELECT id, plan, st, due, upd FROM labs WHERE st NOT IN ('done','cancel')`).all();
  const lab = {}; open.results.forEach(l => { lab[l.plan] = l; });
  const items = results.map(r => { const pr = parse(r.pros, {}), h = parse(r.data, {}).h || {}, sg = parse(r.surg, {}) || {};
    return { id: r.id, name: r.name, phone: h.phone || '', doc: h.doc || '', stage: pr.stage || 'heal', at: pr.at || '', ready: pr.ready || '', lab: lab[r.id] || null, fin: sg.finishedAt || '', map: pr.map || null,
      type: pr2Type(pr), redo: pr.redo || null, after: pr.after || '', wait: pr.wait ? 1 : 0, fail: pr.fail ? 1 : 0, repair: pr.repair ? pr.repair.kind : '', pause: pr.pause ? { until: pr.pause.until || '', stop: pr.pause.stop || '' } : null }; })
    .filter(x => x.stage !== 'done' || x.repair || (x.at && x.at >= new Date(Date.now() - 14 * 864e5).toISOString()));
  const r = { ok: true, items };
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const D = new Set((await db.prepare(`SELECT id FROM plans WHERE ${F7C_DEAD}`).all()).results.map(x => x.id)); if (D.size) r.items = r.items.filter(x => !D.has(x.id)); } } catch (e) { } /* fix7c */
  try { if (r && r.ok && Array.isArray(r.items) && r.items.length) { const { results } = await db.prepare("SELECT id, json_extract(pros,'$.pdoc.name') pd FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.pdoc.name') IS NOT NULL)=1 AND typeof(id)<>''").all(); const M = {}; results.forEach(x => { M[x.id] = x.pd; }); r.items.forEach(x => { if (M[x.id]) { x.pdoc = M[x.id]; x.doc0 = x.doc; x.doc = M[x.id]; } }); } } catch (e) { console.error('m22 prosList', e && e.message); } /* m22 */
  try { const { results } = await db.prepare(`SELECT id, json_extract(pros,'$.hold') AS h FROM plans WHERE pros IS NOT NULL AND json_valid(pros) AND (json_extract(pros,'$.hold') IS NOT NULL)=1 AND typeof(id)<>''`).all(); const M = {}; results.forEach(x => { M[x.id] = parse(x.h, null); }); ((r && r.items) || []).forEach(x => { if (M[x.id]) x.hold = M[x.id]; }); } catch (e) { console.error('m61 prosList', e && e.message); } /* m61a */
  return r;
}

