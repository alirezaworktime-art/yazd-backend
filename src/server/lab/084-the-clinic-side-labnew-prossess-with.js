/* ---- the clinic side: labNew / prosSess with an order ---- */
{ const _n = labNew; labNew = async function (db, req) {
  if (req && req.order && typeof req.order === 'object') { const e = l8OrdErr(req.order); if (e) return { ok: false, error: e }; }
  const r = await _n.apply(this, arguments);
  if (r && r.ok && !r.dup) await l8Ev(db, req, r.id, 'reg', { detail: 'ثبت سفارش از کلینیک' + (req.order && req.order.for ? ' · ' + ({ tryin: 'رزین پیچ‌شونده', rabt: 'رزین اباتمنت', deliv: 'کار نهایی', abut: 'اباتمنت' }[req.order.for] || '') : '') });
  return r; }; }
{ const _p = prosSess; prosSess = async function (db, req) {
  if (req && req.order && typeof req.order === 'object') { const e = l8OrdErr(req.order); if (e) return { ok: false, error: e }; }
  const r = await _p.apply(this, arguments);
  if (r && r.ok && r.lid && req.order && typeof req.order === 'object') { try { await l8PutFields(db, r.lid, req.order); } catch (e) { } }
  return r; }; }
