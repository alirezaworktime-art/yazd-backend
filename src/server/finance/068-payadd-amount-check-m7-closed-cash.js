/* ---- payAdd: amount check (M7), closed cash day (M2), card-to-card / cheque fields (M3) ---- */
{ const _payAdd = payAdd; payAdd = async (db, req) => {
  await fx7Init(db);
  const e = fx7AmtErr(req.pay && req.pay.amount); if (e) return { ok: false, error: e };
  const role = req._r5 || req._role || '';
  const ex = req.pid ? await db.prepare('SELECT st FROM pays WHERE id=?').bind(tcut(req.pid, 60)).first() : null;
  if (role !== 'accountant' && !(ex && ex.st !== 'del') && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) };
  const q = await fx7MapPay(db, req.pay);
  const out = await _payAdd(db, Object.assign({}, req, { pay: q }));
  if (out && out.ok && !out.dup && out.id) { try { await fx7PayCols(db, out.id, q).run(); } catch (x) { } }
  return out;
}; }
