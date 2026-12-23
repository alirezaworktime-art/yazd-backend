const ROLE_LABELS_FOR_LAB = { staff: 'منشی', doctor: 'پزشک طرح درمان', consultant: 'مشاور', surgery: 'پزشک', lab: 'لابراتوار', manager: 'مدیر' };

/* ---- lab8 (owner, 2026-11-04): lab cartable — centers with their doctors (طرف حساب = center), boxes shared by works, supervision log «نظارت»,
   upload fixes, mandatory «ایمپلنت» / «روکش ایمپلنت» on the work-order sheet, one workbench row per order, 70×40 label, searchable pickers,
   process delete, department change after acceptance. Docs: implant/lab8 (report of the lab8 build). ---- */
let LAB_SUPERVISION_READY = false;
const SHARED_LAB_LOGIN_NAME = 'رمز مشترک لاب';
async function initLabSupervisionTables(db) {
  if (LAB_SUPERVISION_READY) return; await initLabOfficeTables(db); await initLabWorkflowTables(db); await initLabLedgerTables(db);
  for (const c of ['parent TEXT', 'hid INTEGER']) { try { await db.prepare('ALTER TABLE lab_acct ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lab_ev (id TEXT PRIMARY KEY, at TEXT, day TEXT, lab TEXT, no INTEGER, pname TEXT, acct TEXT, acctName TEXT, doc TEXT, uid TEXT, uname TEXT, role TEXT, act TEXT, step TEXT, dept TEXT, detail TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_at ON lab_ev (at)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_lab ON lab_ev (lab)')]);
  LAB_SUPERVISION_READY = true;
}
/* who did it: personal lab account name, «رمز مشترک لاب» for the shared lab password, the person / role for clinic logins */
async function getLabEventActor(db, req) {
  const role = req._role || '';
  if (role === 'lab') { const me = await getLabActor(db, req); return { id: me.shared ? 'shared' : (me.id || ''), name: me.shared ? SHARED_LAB_LOGIN_NAME : (me.name || SHARED_LAB_LOGIN_NAME), role }; }
  const u = req._user; return { id: (u && u.id) || '', name: (u && u.name) || trimToLength(req.by, 60) || ROLE_LABELS_FOR_LAB[role] || role, role };
}
async function recordLabEvent(db, req, lid, act, o) {
  o = o || {};
  try {
    await initLabSupervisionTables(db);
    const l = lid ? await db.prepare('SELECT id, no, name, data FROM labs WHERE id=?').bind(String(lid)).first() : null, d = l ? parseJsonOr(l.data, {}) || {} : {}, w = o.who || await getLabEventActor(db, req);
    await db.prepare('INSERT INTO lab_ev (id,at,day,lab,no,pname,acct,acctName,doc,uid,uname,role,act,step,dept,detail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(uuid(), nowIso(), tehranDay(), l ? l.id : trimToLength(lid, 60), l ? l.no : null, l ? (l.name || '') : '', d.acct || '', d.acctName || '', d.doc || '', trimToLength(w.id, 60), trimToLength(w.name, 60), w.role || '', act, trimToLength(o.step, 80), trimToLength(o.dept, 80), trimToLength(o.detail, 500)).run();
  } catch (e) { console.error('lab8 ev', e && e.message); }
}

/* ---- «نظارت» ---- */
async function listLabEvents(db, req) {
  const W = ['1=1'], B = [];
  if (isDay(req.from)) { W.push('at>=?'); B.push(getTehranDayStartIso(req.from)); }
  if (isDay(req.to)) { W.push('at<?'); B.push(getTehranDayStartIso(addDays(1, req.to))); }
  if (req.user) { W.push('uname=?'); B.push(trimToLength(req.user, 60)); }
  const acts = (Array.isArray(req.acts) ? req.acts : (req.act ? [req.act] : [])).map(a => trimToLength(a, 20)).filter(Boolean).slice(0, 30);
  if (acts.length) { W.push(`act IN (${acts.map(() => '?').join(',')})`); B.push(...acts); }
  const q = trimToLength(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/^#/, ''), 60);
  if (q) { if (/^\d+$/.test(q)) { W.push('(no=? OR pname LIKE ?)'); B.push(Number(q), '%' + q + '%'); } else { W.push('(pname LIKE ? OR acctName LIKE ? OR doc LIKE ? OR detail LIKE ?)'); B.push(...Array(4).fill('%' + q + '%')); } }
  const lim = Math.min(3000, Math.max(50, Number(req.limit) || 1000));
  const items = (await db.prepare(`SELECT * FROM lab_ev WHERE ${W.join(' AND ')} ORDER BY at DESC LIMIT ?`).bind(...B, lim).all()).results;
  const people = (await db.prepare('SELECT DISTINCT uname FROM lab_ev WHERE uname<>\'\' ORDER BY uname').all()).results.map(r => r.uname);
  return { ok: true, items, people, lim };
}
