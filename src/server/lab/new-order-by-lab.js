/* the lab makes an order itself: required fields, box, requester; and its search for patients and orders */
/* ---------- lab4 (owner, 2026-10-28): lab cartable by stage tabs (رزین پیچ‌شونده، رزین اباتمنت، کار نهایی، اباتمنت); the lab creates work itself; search ---------- */
const LAB_STAGE_TABS = ['tryin', 'rabt', 'deliv', 'abut'];
const toLabSearchItem = r => { const h = (parseJsonOr(r.pdata, {}) || {}).h || {}; return { id: r.id, plan: r.plan, name: r.name, st: r.st, due: r.due, created: r.created, upd: r.upd, data: parseJsonOr(r.data, {}) || {}, log: parseJsonOr(r.log, []) || [], no: r.no || null, ptype: r.ppros ? getProsthesisType(parseJsonOr(r.ppros, {})) : '', age: h.age || '', doc: h.doc || '', phone: '' }; };
/* createOrderByLab: work the lab enters itself. The sheet fields and the box are checked, a center (not a doctor under it) is the account; after saving come the box,
   the requester and the «نظارت» event. Work for another clinic (no patient) needs nothing. */
async function createOrderByLab(db, req) {
  if (req && !req._m40in && await getPlainLabEmployee(db, req)) return LAB_SECTION_DENIED; /* not for a plain lab employee; _m40in: called from inside an allowed step */
  if (req && !req.id) {
    const o = Object.assign({}, req.order || {}, { _m36free: 1 });
    if (!LAB_STAGE_TABS.includes(String(o.for || ''))) o.for = 'tryin';
    if (!(Array.isArray(o.teeth) && o.teeth.length) && !String(o.note || '').trim()) o.note = 'بدون توضیح';
    req = Object.assign({}, req, { order: o, name: trimToLength(req.name, 80) || 'بدون نام', clinic: trimToLength(req.clinic, 80) || 'نامشخص' });
  }
  await initLabSupervisionTables(db);
  const e = checkWorkOrderFields(req && req.order, !!(req && req.id)); if (e) return { ok: false, error: e };
  let box = ''; try { box = await getValidLabBoxNumber(db, req.box !== undefined ? req.box : (req.order || {}).box); } catch (x) { return { ok: false, error: x.message }; }
  if (req.acct) { const a = await db.prepare('SELECT id, parent, active FROM lab_acct WHERE id=?').bind(String(req.acct)).first(); if (!a) return { ok: false, error: 'طرف حساب پیدا نشد.' }; if (a.parent) return { ok: false, error: 'این نام پزشکِ زیر یک مرکز است؛ مرکز را به‌عنوان طرف حساب انتخاب کنید و پزشک را در «نام پزشک» بنویسید.' }; }
  const f = String((req.order || {}).for || '');
  if (!LAB_STAGE_TABS.includes(f)) return { ok: false, error: 'مرحله‌ی کار را انتخاب کنید.' };
  const d = cleanOrder(req.order); d.for = f;
  if (!d.teeth.length && !d.note) return { ok: false, error: 'دندان‌ها را روی برگه بزنید یا توضیح بنویسید.' };
  { const e2 = await checkSplitWorkChoices(db, d.split); if (e2) return { ok: false, error: e2 }; }
  let plan = '', name = trimToLength(req.name, 80);
  if (req.id) { const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' }; plan = o.id; name = o.name || ((parseJsonOr(o.data, {}) || {}).h || {}).name || name; }
  else { if (!name) return { ok: false, error: 'نام بیمار را بنویسید.' }; d.clinic = trimToLength(req.clinic, 80); if (!d.clinic) return { ok: false, error: 'نام کلینیک را بنویسید.' }; }
  d.byLab = 1; if (req.acct) { await initLabOfficeTables(db); const a5 = await db.prepare('SELECT id, name FROM lab_acct WHERE id=?').bind(String(req.acct)).first(); if (a5) { d.acct = a5.id; d.acctName = a5.name; } }
  const due = isDay(req.due) ? req.due : addDays(10), now = nowIso(), id = trimToLength(req.lid, 60) || uuid();
  { const ex = await db.prepare('SELECT plan FROM labs WHERE id=?').bind(id).first(); if (ex) return { ok: true, id, dup: true }; }
  await db.batch([db.prepare('INSERT OR IGNORE INTO labs (id,plan,name,st,data,due,created,upd,log,no) VALUES (?,?,?,?,?,?,?,?,?,' + getNextNumberSql('labs') + ')')
    .bind(id, plan, name, 'new', JSON.stringify(d), due, now, now, JSON.stringify([{ st: 'new', at: now, by: d.by || 'لابراتوار', note: 'ثبت در لابراتوار', lab: 1 }])), bumpLabVersion(db), bumpQueueVersion(db)]);
  const r = await db.prepare('SELECT no FROM labs WHERE id=?').bind(id).first();
  const res = { ok: true, id, no: r ? r.no : null };
  /* lab8: box, requester from the center, «نظارت» */
  if (box) { const lx = await db.prepare('SELECT data FROM labs WHERE id=?').bind(id).first(); const dx = parseJsonOr(lx && lx.data, {}) || {}; dx.box = box; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(dx), id).run(); }
  await fillRequestingDoctor(db, id);
  await recordLabEvent(db, req, id, 'reg', { detail: 'ثبت در لابراتوار' + (box ? ' · جعبه ' + box : '') });
  return res;
}
async function searchPatientsForLab(db, req) {
  if (req && !req._m40in && await getPlainLabEmployee(db, req)) return LAB_SECTION_DENIED; /* not for a plain lab employee; _m40in: called from inside an allowed step */
  const q = trimToLength(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim(), 40);
  if (q.length < 2) return { ok: true, items: [] };
  const { results } = await db.prepare(`SELECT id, name, data, pros, surg FROM plans WHERE (name LIKE ? OR nid = ?) AND COALESCE(queue,'')<>'lost' ORDER BY rowid DESC LIMIT 15`).bind('%' + q + '%', /^\d{10}$/.test(q) ? q : '-').all();
  return { ok: true, items: results.map(r => { const h = (parseJsonOr(r.data, {}) || {}).h || {}, pr = parseJsonOr(r.pros, {}) || {}, ses = (parseJsonOr(r.surg, {}) || {}).sessions || [], imp = {};
    ses.forEach(s => Object.keys(s.imp || {}).forEach(k => { imp[k] = s.imp[k]; }));
    return { id: r.id, name: r.name || h.name || '', age: h.age || '', doc: h.doc || '', map: pr.map || {}, imp: Object.keys(imp), brand: [...new Set(Object.keys(imp).map(k => (imp[k] || {}).b).filter(Boolean))].join('، ') }; }) };
}
async function searchLabOrders(db, req) {
  if (req && !req._m40in && await getPlainLabEmployee(db, req)) return LAB_SECTION_DENIED; /* not for a plain lab employee; _m40in: called from inside an allowed step */
  const raw = String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/^#/, '').trim(), q = trimToLength(raw, 40);
  if (!q) return { ok: true, items: [] };
  const n = /^\d+$/.test(q) ? Number(q) : -1;
  const { results } = await db.prepare(`SELECT l.*, p.data AS pdata, p.pros AS ppros FROM labs l LEFT JOIN plans p ON p.id=l.plan WHERE l.no=? OR l.name LIKE ? ORDER BY l.created DESC LIMIT 40`).bind(n, '%' + q + '%').all();
  return { ok: true, items: results.map(toLabSearchItem) };
}

async function listCenterDoctors(db, id) { return (await db.prepare('SELECT id, name FROM lab_acct WHERE parent=? AND active=1 AND COALESCE(hid,0)=0 ORDER BY name').bind(String(id)).all()).results; }
async function fillRequestingDoctor(db, lid) {
  const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return; const d = parseJsonOr(l.data, {}) || {}; if (!d.acct) return;
  const a = await db.prepare('SELECT id, name FROM lab_acct WHERE id=?').bind(d.acct).first(); if (!a) return; const K = await listCenterDoctors(db, a.id); let ch = false;
  if (!String(d.doc || '').trim() && !K.length) { d.doc = a.name; ch = true; }
  const k = K.find(x => x.name === String(d.doc || '').trim()); if (k && d.docId !== k.id) { d.docId = k.id; ch = true; } else if (!k && d.docId) { delete d.docId; ch = true; }
  if (ch) await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), String(lid)).run();
}
