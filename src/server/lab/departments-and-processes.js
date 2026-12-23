/* lab workflow inside the lab cartable (departments → processes → steps, workbench, returns, files) */
const LAB_WORKFLOW_SEED = {"d":[[101,"اسکن",{"upload":1},1,1],[102,"طراحی",{"upload":1},1,2],[103,"ساخت",{},1,3],[104,"پرداخت",{},1,4],[105,"ارسال کار نهایی",{},1,5]],"p":[[101,"پروسه‌ی نمونه",[[101,0],[102,0],[103,0],[104,0],[105,0]],1]],"w":[[101,"نوع کار نمونه",101,1,1]],"c":["A1","A2","A3","A3.5","B1","B2","C1","D2"],"s":[]};
let LAB_WORKFLOW_READY = false, LAB_DEFINITIONS_CACHE = null;
async function initLabWorkflowTables(db) {
  if (LAB_WORKFLOW_READY) return;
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
    const S = LAB_WORKFLOW_SEED, now = nowIso(), ops = [];
    S.d.forEach(([id, name, fl, act, sort]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_dept (id,name,flags,active,sort) VALUES (?,?,?,?,?)').bind(id, name, JSON.stringify(fl || {}), act ? 1 : 0, sort || 0)));
    S.p.forEach(([id, name, steps, act]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_proc (id,name,steps,active) VALUES (?,?,?,?)').bind(id, name, JSON.stringify(steps.map(([d, g]) => ({ d, g: g || 0 }))), act ? 1 : 0)));
    S.w.forEach(([id, name, proc, act, sort]) => ops.push(db.prepare('INSERT OR IGNORE INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,?,?)').bind(id, name, proc || null, act ? 1 : 0, sort || 0)));
    const ex = new Set((await db.prepare(`SELECT name FROM users WHERE role='lab'`).all()).results.map(u => u.name));
    S.s.filter(([n]) => !ex.has(n)).forEach(([n, depts, sup, rec, des]) => ops.push(db.prepare('INSERT INTO users (id,name,role,ph,pk,active,created,upd,by,lab) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(uuid(), n, 'lab', null, null, 0, now, now, 'سامانه‌ی لابراتوار', JSON.stringify({ depts, sup: sup ? 1 : 0, recep: rec ? 1 : 0, designer: des ? 1 : 0 }))));
    ops.push(kvSet(db, 'l2colors', JSON.stringify(S.c)), kvSet(db, 'l2seed', now), kvSet(db, 'l2ver', String(Date.now())));
    for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80));
  }
  { const r = await db.prepare('SELECT id FROM labs WHERE no IS NULL ORDER BY created').all();
    if (r.results.length) { let n = Math.max(Number((await db.prepare('SELECT MAX(no) m FROM labs').first() || {}).m) || 1000, await getHighestDeletedNumber(db, 'labs')); /* audit2 #13 */ await db.batch(r.results.map(x => db.prepare('UPDATE labs SET no=? WHERE id=?').bind(++n, x.id))); } }
  LAB_WORKFLOW_READY = true;
}
const bumpLabDefinitionsVersion = db => kvSet(db, 'l2ver', String(Date.now()));
async function getLabDefinitions(db) {
  const v = (await kvGet(db, 'l2ver')) || '0';
  if (LAB_DEFINITIONS_CACHE && LAB_DEFINITIONS_CACHE.v === v) return LAB_DEFINITIONS_CACHE.d;
  const [d, p, w, c, u] = await Promise.all([db.prepare('SELECT * FROM lab_dept ORDER BY sort, id').all(), db.prepare('SELECT * FROM lab_proc ORDER BY name').all(), db.prepare('SELECT * FROM lab_wt ORDER BY sort, id').all(), kvGet(db, 'l2colors'),
    db.prepare(`SELECT id, name, active, lab, CASE WHEN ph IS NOT NULL AND ph<>'' THEN 1 ELSE 0 END hp FROM users WHERE role='lab' ORDER BY name`).all()]);
  const out = { v, depts: d.results.map(x => ({ id: x.id, name: x.name, flags: parseJsonOr(x.flags, {}) || {}, active: x.active ? 1 : 0, sort: x.sort || 0 })),
    procs: p.results.map(x => ({ id: x.id, name: x.name, steps: parseJsonOr(x.steps, []) || [], active: x.active ? 1 : 0 })),
    wts: w.results.map(x => ({ id: x.id, name: x.name, proc: x.proc || null, active: x.active ? 1 : 0, sort: x.sort || 0 })),
    colors: parseJsonOr(c, []) || [],
    staff: u.results.map(x => { const L = parseJsonOr(x.lab, {}) || {}; return { id: x.id, name: x.name, active: x.active ? 1 : 0, hp: x.hp ? 1 : 0, depts: Array.isArray(L.depts) ? L.depts : [], sup: L.sup ? 1 : 0, recep: L.recep ? 1 : 0, designer: L.designer ? 1 : 0, nw: L.nw ? 1 : 0 }; }) };
  LAB_DEFINITIONS_CACHE = { v, d: out }; return out;
}
/* runLabDefinitionsOp: departments, processes, work types, colours. The one-time «QC» / «مجوز خروج» migration runs first for the lab and the manager; a plain lab
   employee only reads, names only. */
async function runLabDefinitionsOp(db, req, role) {
  const op = String(req.op || 'get');
  const me40 = role === 'lab' ? await getPlainLabEmployee(db, req) : null;
  if (me40 && op !== 'get') return LAB_SECTION_DENIED;
  if (role === 'lab' || role === 'manager') await removeObsoleteLabSteps(db);
  if (op === 'get') { const D = await getLabDefinitions(db); const out = Object.assign({ ok: true }, D); if (role !== 'lab' && role !== 'manager') out.staff = D.staff.filter(s => s.active).map(s => ({ id: s.id, name: s.name }));
    if (me40 && out && out.ok) { for (const k of Object.keys(out)) if (/^(plist|plists|acct|accts|price|prices|inv|ledger|set)$/.test(k)) delete out[k];
      if (Array.isArray(out.staff)) out.staff = out.staff.map(s => ({ id: s.id, name: s.name, active: s.active, depts: s.depts, sup: s.sup, recep: s.recep, designer: s.designer, nw: s.nw })); out.m40 = 1; }
    return out; }
  const me = await getLabActor(db, req); if (!(role === 'manager' || (role === 'lab' && me.sup))) return { ok: false, error: 'تعریف‌ها را سرپرست لابراتوار یا مدیر تغییر می‌دهد.' };
  const x = req.x || {}, act = x.active === false || x.active === 0 ? 0 : 1, name = trimToLength(x.name, 120);
  const D = await getLabDefinitions(db);
  if (op === 'dept') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const fl = {}, F = x.flags || {}; if (F.upload) fl.upload = 1; if (F.single) fl.single = 1; if (F.test) fl.test = 1; { const m26d = trimToLength(String(F.desc || '').trim(), 300); if (m26d) fl.desc = m26d; } for (const k of ['acceptMin', 'acceptDay', 'doneMin', 'doneDay']) { const v = Math.max(0, Math.min(9999, Number(F[k]) || 0)); if (v) fl[k] = v; }
    let id = Number(x.id) || 0;
    if (id && D.depts.some(d => d.id === id)) await db.batch([db.prepare('UPDATE lab_dept SET name=?, flags=?, active=?, sort=? WHERE id=?').bind(name, JSON.stringify(fl), act, Number(x.sort) || 0, id), db.prepare('UPDATE lab_step SET dname=? WHERE dept=? AND st IN (\'pend\',\'acc\')').bind(name, id)]);
    else { id = Math.max(100, ...D.depts.map(d => d.id)) + 1; await db.prepare('INSERT INTO lab_dept (id,name,flags,active,sort) VALUES (?,?,?,?,?)').bind(id, name, JSON.stringify(fl), act, Number(x.sort) || D.depts.length + 1).run(); }
    await bumpLabDefinitionsVersion(db).run(); return { ok: true, id };
  }
  if (op === 'proc') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const steps = (Array.isArray(x.steps) ? x.steps : []).slice(0, 40).map(s => ({ d: Number(s.d), g: Math.max(0, Math.min(20, Number(s.g) || 0)) })).filter(s => D.depts.some(d => d.id === s.d));
    if (!steps.length) return { ok: false, error: 'دست‌کم یک مرحله بگذارید.' };
    let id = Number(x.id) || 0;
    if (id && D.procs.some(p => p.id === id)) await db.prepare('UPDATE lab_proc SET name=?, steps=?, active=? WHERE id=?').bind(name, JSON.stringify(steps), act, id).run();
    else { id = Math.max(1000, ...D.procs.map(p => p.id)) + 1; await db.prepare('INSERT INTO lab_proc (id,name,steps,active) VALUES (?,?,?,?)').bind(id, name, JSON.stringify(steps), act).run(); }
    await bumpLabDefinitionsVersion(db).run(); return { ok: true, id };
  }
  if (op === 'wt') {
    if (name.length < 2) return { ok: false, error: 'نام را بنویسید.' };
    const proc = x.proc && D.procs.some(p => p.id === Number(x.proc)) ? Number(x.proc) : null;
    let id = Number(x.id) || 0;
    if (id && D.wts.some(w => w.id === id)) await db.prepare('UPDATE lab_wt SET name=?, proc=?, active=?, sort=? WHERE id=?').bind(name, proc, act, Number(x.sort) || 0, id).run();
    else { id = Math.max(1000, ...D.wts.map(w => w.id)) + 1; await db.prepare('INSERT INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,?,?)').bind(id, name, proc, act, Number(x.sort) || D.wts.length + 1).run(); }
    await bumpLabDefinitionsVersion(db).run(); return { ok: true, id };
  }
  if (op === 'colors') { const c = (Array.isArray(x.colors) ? x.colors : []).map(v => trimToLength(v, 12)).filter(Boolean).slice(0, 80); await db.batch([kvSet(db, 'l2colors', JSON.stringify(c)), bumpLabDefinitionsVersion(db)]); return { ok: true }; }
  return { ok: false, error: 'درخواست نامعتبر' };
}

/* ---- process delete ---- */
async function getLabProcessUsage(db, id) {
  const wts = (await db.prepare('SELECT id, name FROM lab_wt WHERE proc=?').bind(id).all()).results;
  const orders = (await db.prepare(`SELECT COUNT(*) n FROM labs WHERE json_valid(data) AND (CAST(json_extract(data,'$.proc') AS INTEGER)=? OR EXISTS (SELECT 1 FROM json_each(labs.data,'$.parts') pp WHERE CAST(json_extract(pp.value,'$.proc') AS INTEGER)=?))`).bind(id, id).first()).n;
  return { wts, orders, builtin: id === SCREW_RESIN_PROCESS_ID ? 1 : 0 };
}
async function deleteLabProcess(db, req) {
  const id = Number(req.id) || 0, D = await getLabDefinitions(db), p = D.procs.find(x => x.id === id); if (!p) return { ok: false, error: 'پروسه پیدا نشد.' };
  if (id === SCREW_RESIN_PROCESS_ID) return { ok: false, error: '«' + p.name + '» پروسه‌ی پایه‌ی کارهای رزین است و حذف نمی‌شود؛ مراحلش را می‌توانید ویرایش کنید.' };
  const u = await getLabProcessUsage(db, id);
  if (!u.wts.length && !u.orders) { await db.batch([db.prepare('DELETE FROM lab_proc WHERE id=?').bind(id), bumpLabDefinitionsVersion(db)]); return { ok: true, hard: 1, name: p.name }; }
  if (!req.force) return { ok: false, error: 'این پروسه استفاده شده است.', use: u };
  await db.batch([db.prepare('UPDATE lab_wt SET proc=NULL WHERE proc=?').bind(id), db.prepare('UPDATE lab_proc SET active=0 WHERE id=?').bind(id), bumpLabDefinitionsVersion(db)]);
  return { ok: true, hard: 0, wts: u.wts.length, orders: u.orders, name: p.name };
}
