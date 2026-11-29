/* ---- M5: the doctors' discount is shared only over lines with a doctor share; the remainder goes to the last of those ---- */
/* (the shared doctors' discount itself is computed in finInvCalc, finance/044) */
{ const _is = finInvSave; finInvSave = async (db, req, role) => {
  await fx7Init(db); const x = req.inv || {};
  const e = fx7AmtList(x.pays, 'دریافت') || fx7AmtErr(x.discC, 'تخفیف کلینیک') || fx7AmtErr(x.discD, 'تخفیف پزشک') || fx7AmtErr(x.parts, 'فروش قطعات'); if (e) return { ok: false, error: e };
  const P = Array.isArray(x.pays) ? x.pays.filter(p => p && p.amount) : [];
  if (P.length && role !== 'accountant' && await fx7Closed(db, tehranDay())) return { ok: false, error: FX7_CLOSED(tehranDay()) };
  for (const p of P) if (p.kind === 'card' && !p.pos && !FIN1_ACC.includes(p.acct)) return { ok: false, error: 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' };
  const pays = []; for (const p of (Array.isArray(x.pays) ? x.pays : [])) pays.push(await fx7MapPay(db, p));
  const out = await _is(db, Object.assign({}, req, { inv: Object.assign({}, x, { pays }) }), role); FX7_X = null;
  if (out && out.ok && x.plan) { try { await fx7FixXfer(db, String(x.plan)); } catch (z) { } }
  return out; }; }
/* layers: invoices (finance/044) + M4/M5 (the cache of invoices outside the plan, FX7_X, is dropped after every answer) */
async function finInvVoid(db, req) {
  const o = await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(); if (!o || o.st === 'void') { FX7_X = null; return { ok: false, error: 'صورتحساب پیدا نشد.' }; }
  const set = await finSet(db); if (set.lockDay && o.day <= set.lockDay) { FX7_X = null; return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' }; }
  if (!tcut(req.note, 200)) { FX7_X = null; return { ok: false, error: 'علت ابطال را بنویسید.' }; }
  await db.batch([...(o.doc ? finVoidOps(db, o.doc, req.by, req.note) : []), db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?`).bind(tcut(req.note, 200), o.id)]);
  FX7_X = null; return { ok: true };
}
/* a voided invoice takes its counter payments with it — layers: fx4 (finance/053) + M4/M5 (FX7_X dropped after every answer) */
async function fx4InvVoid(db, req) {
  const o = await db.prepare('SELECT id, st FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first();
  const r = await finInvVoid(db, req); if (!r || !r.ok || !o) { FX7_X = null; return r; }
  const now = nowIso(), u = await db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — صورتحساب باطل شد' WHERE substr(id, 1, ?) = ? AND st<>'del'`).bind(now, ('iv-' + o.id.slice(0, 36) + '-').length, 'iv-' + o.id.slice(0, 36) + '-').run();
  if (u.meta.changes) { await bump(db).run(); FIN_SYNC_AT = 0; FIN_FP = ''; }
  FX7_X = null; return Object.assign({}, r, { pays: u.meta.changes || 0 });
}

