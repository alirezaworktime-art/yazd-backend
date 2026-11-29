/* ---- the lab's own new order: mandatory fields, box, requester from the center ---- */
async function l8BoxOk(db, box) {
  const b = String(l5Num(box) || ''); if (!b) return '';
  const n = (await db.prepare('SELECT COUNT(*) n FROM lab_box').first()).n; if (!n) return b;
  const r = await db.prepare('SELECT no FROM lab_box WHERE no=? AND active=1').bind(b).first(); if (!r) throw new Error('جعبه‌ی ' + b + ' در فهرست جعبه‌ها نیست؛ در «تعاریف › جعبه‌ها» اضافه کنید.'); return b;
}
async function l8Kids(db, id) { return (await db.prepare('SELECT id, name FROM lab_acct WHERE parent=? AND active=1 AND COALESCE(hid,0)=0 ORDER BY name').bind(String(id)).all()).results; }
async function l8FillDoc(db, lid) {
  const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(String(lid)).first(); if (!l) return; const d = parse(l.data, {}) || {}; if (!d.acct) return;
  const a = await db.prepare('SELECT id, name FROM lab_acct WHERE id=?').bind(d.acct).first(); if (!a) return; const K = await l8Kids(db, a.id); let ch = false;
  if (!String(d.doc || '').trim() && !K.length) { d.doc = a.name; ch = true; }
  const k = K.find(x => x.name === String(d.doc || '').trim()); if (k && d.docId !== k.id) { d.docId = k.id; ch = true; } else if (!k && d.docId) { delete d.docId; ch = true; }
  if (ch) await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), String(lid)).run();
}
{ const _n = lab4New; lab4New = async function (db, req) {
  await l8Init(db);
  const e = l8OrdErr(req && req.order); if (e) return { ok: false, error: e };
  let box = ''; try { box = await l8BoxOk(db, req.box !== undefined ? req.box : (req.order || {}).box); } catch (x) { return { ok: false, error: x.message }; }
  if (req.acct) { const a = await db.prepare('SELECT id, parent, active FROM lab_acct WHERE id=?').bind(String(req.acct)).first(); if (!a) return { ok: false, error: 'طرف حساب پیدا نشد.' }; if (a.parent) return { ok: false, error: 'این نام پزشکِ زیر یک مرکز است؛ مرکز را به‌عنوان طرف حساب انتخاب کنید و پزشک را در «نام پزشک» بنویسید.' }; }
  const r = await _n.apply(this, arguments);
  if (r && r.ok && !r.dup) {
    if (box) { const l = await db.prepare('SELECT data FROM labs WHERE id=?').bind(r.id).first(); const d = parse(l && l.data, {}) || {}; d.box = box; await db.prepare('UPDATE labs SET data=? WHERE id=?').bind(JSON.stringify(d), r.id).run(); }
    await l8FillDoc(db, r.id);
    await l8Ev(db, req, r.id, 'reg', { detail: 'ثبت در لابراتوار' + (box ? ' · جعبه ' + box : '') });
  }
  return r; }; }
