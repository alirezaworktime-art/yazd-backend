/* ---------- lab4 (owner, 2026-10-28): lab cartable by stage tabs (رزین پیچ‌شونده، رزین اباتمنت، کار نهایی، اباتمنت); the lab creates work itself; search ---------- */
const L4_FOR = ['tryin', 'rabt', 'deliv', 'abut'];
const l4Item = r => { const h = (parse(r.pdata, {}) || {}).h || {}; return { id: r.id, plan: r.plan, name: r.name, st: r.st, due: r.due, created: r.created, upd: r.upd, data: parse(r.data, {}) || {}, log: parse(r.log, []) || [], no: r.no || null, ptype: r.ppros ? pr2Type(parse(r.ppros, {})) : '', age: h.age || '', doc: h.doc || '', phone: '' }; };
/* layers: lab4 + lab8 (lab/085: mandatory sheet fields, box from the list, a center as the account, then box / requester / «نظارت» event)
   + m36 (lab/146: new work for another clinic needs nothing); m40 (lab/148) still wraps it */
async function lab4New__0(db, req) {
  if (req && !req.id) { /* m36 */
    const o = Object.assign({}, req.order || {}, { _m36free: 1 });
    if (!L4_FOR.includes(String(o.for || ''))) o.for = 'tryin';
    if (!(Array.isArray(o.teeth) && o.teeth.length) && !String(o.note || '').trim()) o.note = 'بدون توضیح';
    req = Object.assign({}, req, { order: o, name: tcut(req.name, 80) || 'بدون نام', clinic: tcut(req.clinic, 80) || 'نامشخص' });
  }
  await l8Init(db); /* lab8 */
  const e = l8OrdErr(req && req.order); if (e) return { ok: false, error: e };
  let box = ''; try { box = await l8BoxOk(db, req.box !== undefined ? req.box : (req.order || {}).box); } catch (x) { return { ok: false, error: x.message }; }
  if (req.acct) { const a = await db.prepare('SELECT id, parent, active FROM lab_acct WHERE id=?').bind(String(req.acct)).first(); if (!a) return { ok: false, error: 'طرف حساب پیدا نشد.' }; if (a.parent) return { ok: false, error: 'این نام پزشکِ زیر یک مرکز است؛ مرکز را به‌عنوان طرف حساب انتخاب کنید و پزشک را در «نام پزشک» بنویسید.' }; }
  const f = String((req.order || {}).for || '');
  if (!L4_FOR.includes(f)) return { ok: false, error: 'مرحله‌ی کار را انتخاب کنید.' };
  const d = cleanOrder(req.order); d.for = f;
  if (!d.teeth.length && !d.note) return { ok: false, error: 'دندان‌ها را روی برگه بزنید یا توضیح بنویسید.' };
  let plan = '', name = tcut(req.name, 80);
  if (req.id) { const o = await getRow(db, req.id); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' }; plan = o.id; name = o.name || ((parse(o.data, {}) || {}).h || {}).name || name; }
  else { if (!name) return { ok: false, error: 'نام بیمار را بنویسید.' }; d.clinic = tcut(req.clinic, 80); if (!d.clinic) return { ok: false, error: 'نام کلینیک را بنویسید.' }; }
  d.byLab = 1; if (req.acct) { await l5Init(db); const a5 = await db.prepare('SELECT id, name FROM lab_acct WHERE id=?').bind(String(req.acct)).first(); if (a5) { d.acct = a5.id; d.acctName = a5.name; } }
  const due = isDay(req.due) ? req.due : addDays(10), now = nowIso(), id = tcut(req.lid, 60) || uuid();
  { const ex = await db.prepare('SELECT plan FROM labs WHERE id=?').bind(id).first(); if (ex) return { ok: true, id, dup: true }; }
  await db.batch([db.prepare('INSERT OR IGNORE INTO labs (id,plan,name,st,data,due,created,upd,log,no) VALUES (?,?,?,?,?,?,?,?,?,' + m33NoNext('labs') + ')')
    .bind(id, plan, name, 'new', JSON.stringify(d), due, now, now, JSON.stringify([{ st: 'new', at: now, by: d.by || 'لابراتوار', note: 'ثبت در لابراتوار', lab: 1 }])), lbump(db), bump(db)]);
  const r = await db.prepare('SELECT no FROM labs WHERE id=?').bind(id).first();
  const res = { ok: true, id, no: r ? r.no : null };
  /* lab8: box, requester from the center, «نظارت» */
  if (box) { const lx = await db.prepare('SELECT data FROM labs WHERE id=?').bind(id).first(); const dx = parse(lx && lx.data, {}) || {}; dx.box = box; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(dx), id).run(); }
  await l8FillDoc(db, id);
  await l8Ev(db, req, id, 'reg', { detail: 'ثبت در لابراتوار' + (box ? ' · جعبه ' + box : '') });
  return res;
}
/* lab4New layer 1 (was lab/148-m40-a-plain-lab-employee-not.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function lab4New(db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return lab4New__0.apply(this, arguments); }
async function lab4Pats__0(db, req) {
  const q = tcut(String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim(), 40);
  if (q.length < 2) return { ok: true, items: [] };
  const { results } = await db.prepare(`SELECT id, name, data, pros, surg FROM plans WHERE (name LIKE ? OR nid = ?) AND COALESCE(queue,'')<>'lost' ORDER BY rowid DESC LIMIT 15`).bind('%' + q + '%', /^\d{10}$/.test(q) ? q : '-').all();
  return { ok: true, items: results.map(r => { const h = (parse(r.data, {}) || {}).h || {}, pr = parse(r.pros, {}) || {}, ses = (parse(r.surg, {}) || {}).sessions || [], imp = {};
    ses.forEach(s => Object.keys(s.imp || {}).forEach(k => { imp[k] = s.imp[k]; }));
    return { id: r.id, name: r.name || h.name || '', age: h.age || '', doc: h.doc || '', map: pr.map || {}, imp: Object.keys(imp), brand: [...new Set(Object.keys(imp).map(k => (imp[k] || {}).b).filter(Boolean))].join('، ') }; }) };
}
/* lab4Pats layer 1 (was lab/148-m40-a-plain-lab-employee-not.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function lab4Pats(db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return lab4Pats__0.apply(this, arguments); }
async function lab4Find__0(db, req) {
  const raw = String(req.q || '').replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/^#/, '').trim(), q = tcut(raw, 40);
  if (!q) return { ok: true, items: [] };
  const n = /^\d+$/.test(q) ? Number(q) : -1;
  const { results } = await db.prepare(`SELECT l.*, p.data AS pdata, p.pros AS ppros FROM labs l LEFT JOIN plans p ON p.id=l.plan WHERE l.no=? OR l.name LIKE ? ORDER BY l.created DESC LIMIT 40`).bind(n, '%' + q + '%').all();
  return { ok: true, items: results.map(l4Item) };
}
/* lab4Find layer 1 (was lab/148-m40-a-plain-lab-employee-not.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function lab4Find(db, req) { if (req && !req._m40in && await m40Me(db, req)) return M40_NO; return lab4Find__0.apply(this, arguments); }
/* «رزین پیچ‌شونده» tab: fixed short process (owner): اسکن کیلینیک → طراحی رزین → پرینت رزین → رزین پیچ شونده → QC → ارسال به کلینیک */
const L4_RS = 990001, L4_RS_STEPS = [29, 5, 6, 21, 42, 7];
let L4_OK = false;
async function lab4Init(db) {
  if (L4_OK) return; await l2Init(db);
  const have = (await db.prepare(`SELECT id FROM lab_dept WHERE id IN (${L4_RS_STEPS.join(',')})`).all()).results.map(r => r.id);
  const steps = L4_RS_STEPS.filter(id => have.includes(id)).map(d => ({ d, g: 0 }));
  if (!steps.length) { L4_OK = true; return; }
  const p = await db.prepare('SELECT id FROM lab_proc WHERE id=?').bind(L4_RS).first(), w = await db.prepare('SELECT id FROM lab_wt WHERE id=?').bind(L4_RS).first();
  if (!p || !w) {
    await db.batch([db.prepare('INSERT OR IGNORE INTO lab_proc (id,name,steps,active) VALUES (?,?,?,1)').bind(L4_RS, 'رزین پیچ‌شونده', JSON.stringify(steps)),
      db.prepare('INSERT OR IGNORE INTO lab_wt (id,name,proc,active,sort) VALUES (?,?,?,1,-1)').bind(L4_RS, 'رزین پیچ‌شونده', L4_RS), kvSet(db, 'l2ver', String(Date.now()))]);
  }
  L4_OK = true;
}
/* layers: lab4 + m36 (lab/146: with no work type chosen, the work type remembered for the order's stage is used; errors there are swallowed); m40 (lab/148) still wraps it */
async function lab4Start__0(db, req) {
  try { const fromSet = req.from !== undefined && req.from !== '' && req.from !== null; /* m36 */
    if (!req.wt && !req.proc && !fromSet && !(Array.isArray(req.parts) && req.parts.length)) { const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(), f = l ? (parse(l.data, {}) || {}).for : '', m = parse(await kvGet(db, 'm36:stwt'), {}) || {};
      if (f && m[f]) { await l2Init(db); const w = (await l2Defs(db)).wts.find(x => x.id === Number(m[f]) && x.active); if (w) req = Object.assign({}, req, { wt: w.id }); } } } catch (e) { }
  await lab4Init(db);
  const fromSet = req.from !== undefined && req.from !== '' && req.from !== null;
  if (!req.wt && !req.proc && !fromSet) { const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(req.lid || '')).first(); const f = l ? (parse(l.data, {}) || {}).for : ''; if (l && (!f || f === 'tryin' || !L4_FOR.includes(f))) req = Object.assign({}, req, { wt: L4_RS }); }
  return labStart(db, req);
}
/* lab4Start layer 1 (was lab/148-m40-a-plain-lab-employee-not.js): m40 — not for a plain lab employee when called directly (req._m40in marks a call made from inside an allowed step operation) */
async function lab4Start(db, req) { if (req && !req._m40in) { const me = await m40Me(db, req); if (me && !(await l15New(db, me, req.lid))) return M40_NO; } return lab4Start__0.apply(this, arguments); } /* lab15 #2 */

