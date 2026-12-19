/* ---- process delete ---- */
async function l8ProcUse(db, id) {
  const wts = (await db.prepare('SELECT id, name FROM lab_wt WHERE proc=?').bind(id).all()).results;
  const orders = (await db.prepare(`SELECT COUNT(*) n FROM labs WHERE json_valid(data) AND (CAST(json_extract(data,'$.proc') AS INTEGER)=? OR EXISTS (SELECT 1 FROM json_each(labs.data,'$.parts') pp WHERE CAST(json_extract(pp.value,'$.proc') AS INTEGER)=?))`).bind(id, id).first()).n;
  return { wts, orders, builtin: id === L4_RS ? 1 : 0 };
}
async function l8ProcDel(db, req) {
  const id = Number(req.id) || 0, D = await l2Defs(db), p = D.procs.find(x => x.id === id); if (!p) return { ok: false, error: 'پروسه پیدا نشد.' };
  if (id === L4_RS) return { ok: false, error: '«' + p.name + '» پروسه‌ی پایه‌ی کارهای رزین است و حذف نمی‌شود؛ مراحلش را می‌توانید ویرایش کنید.' };
  const u = await l8ProcUse(db, id);
  if (!u.wts.length && !u.orders) { await db.batch([db.prepare('DELETE FROM lab_proc WHERE id=?').bind(id), l2bump(db)]); return { ok: true, hard: 1, name: p.name }; }
  if (!req.force) return { ok: false, error: 'این پروسه استفاده شده است.', use: u };
  await db.batch([db.prepare('UPDATE lab_wt SET proc=NULL WHERE proc=?').bind(id), db.prepare('UPDATE lab_proc SET active=0 WHERE id=?').bind(id), l2bump(db)]);
  return { ok: true, hard: 0, wts: u.wts.length, orders: u.orders, name: p.name };
}
