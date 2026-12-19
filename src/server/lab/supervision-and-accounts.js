/* ---- lab8 (owner, 2026-11-04): lab cartable — centers with their doctors (طرف حساب = center), boxes shared by works, supervision log «نظارت»,
   upload fixes, mandatory «ایمپلنت» / «روکش ایمپلنت» on the work-order sheet, one workbench row per order, 70×40 label, searchable pickers,
   process delete, department change after acceptance. Docs: implant/lab8 (report of the lab8 build). ---- */
let L8_OK = false;
const L8_SHARED = 'رمز مشترک لاب';
async function l8Init(db) {
  if (L8_OK) return; await l5Init(db); await l2Init(db); await l6Init(db);
  for (const c of ['parent TEXT', 'hid INTEGER']) { try { await db.prepare('ALTER TABLE lab_acct ADD COLUMN ' + c).run(); } catch (e) { } }
  await db.batch([db.prepare('CREATE TABLE IF NOT EXISTS lab_ev (id TEXT PRIMARY KEY, at TEXT, day TEXT, lab TEXT, no INTEGER, pname TEXT, acct TEXT, acctName TEXT, doc TEXT, uid TEXT, uname TEXT, role TEXT, act TEXT, step TEXT, dept TEXT, detail TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_at ON lab_ev (at)'), db.prepare('CREATE INDEX IF NOT EXISTS lab_ev_lab ON lab_ev (lab)')]);
  L8_OK = true;
}
/* who did it: personal lab account name, «رمز مشترک لاب» for the shared lab password, the person / role for clinic logins */
async function l8Who(db, req) {
  const role = req._role || '';
  if (role === 'lab') { const me = await l2Me(db, req); return { id: me.shared ? 'shared' : (me.id || ''), name: me.shared ? L8_SHARED : (me.name || L8_SHARED), role }; }
  const u = req._user; return { id: (u && u.id) || '', name: (u && u.name) || tcut(req.by, 60) || ROLE_LBL_S[role] || role, role };
}
async function l8Ev(db, req, lid, act, o) {
  o = o || {};
  try {
    await l8Init(db);
    const l = lid ? await db.prepare('SELECT id, no, name, data FROM labs WHERE id=?').bind(String(lid)).first() : null, d = l ? parse(l.data, {}) || {} : {}, w = o.who || await l8Who(db, req);
    await db.prepare('INSERT INTO lab_ev (id,at,day,lab,no,pname,acct,acctName,doc,uid,uname,role,act,step,dept,detail) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(uuid(), nowIso(), tehranDay(), l ? l.id : tcut(lid, 60), l ? l.no : null, l ? (l.name || '') : '', d.acct || '', d.acctName || '', d.doc || '', tcut(w.id, 60), tcut(w.name, 60), w.role || '', act, tcut(o.step, 80), tcut(o.dept, 80), tcut(o.detail, 500)).run();
  } catch (e) { console.error('lab8 ev', e && e.message); }
}
