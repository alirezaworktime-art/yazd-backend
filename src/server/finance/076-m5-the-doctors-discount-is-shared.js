/* ---- M5: the doctors' discount is shared only over lines with a doctor share; the remainder goes to the last of those ---- */
/* (the shared doctors' discount itself is computed in finInvCalc, finance/044) */
/* the amount checks, the closed cash day, the mapped payments and the FX7_X reset around the invoice are the M5 / M7 part of the single finInvSave definition (finance/044) */
/* layers: invoices (finance/044) + M4/M5 (the cache of invoices outside the plan, FX7_X, is dropped after every answer) */
async function finInvVoid(db, req) {
  const o = await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(); if (!o || o.st === 'void') { FX7_X = null; return { ok: false, error: 'صورتحساب پیدا نشد.' }; }
  const set = await finSet(db); if (set.lockDay && o.day <= set.lockDay) { FX7_X = null; return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' }; }
  if (!tcut(req.note, 200)) { FX7_X = null; return { ok: false, error: 'علت ابطال را بنویسید.' }; }
  await db.batch([...(o.doc ? finVoidOps(db, o.doc, req.by, req.note) : []), db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?`).bind(tcut(req.note, 200), o.id)]);
  FX7_X = null;
  /* audit2 money R1 (#2): a person's form took work off the day's automatic invoice (reduced or voided it); voiding that form puts the work back on the
     automatic invoice at once, so no work of the day is left unbilled (days before m1from keep the old rule: the automatic invoice was never reduced) */
  let auto = '';
  if (o.by !== 'خودکار' && o.plan && !String(o.plan).startsWith('x:') && isDay(o.day) && o.day >= await m1From(db)) {
    try { await xlAuto(db, String(o.plan), o.day, req.by); const a = await db.prepare(`SELECT id FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار'`).bind(o.plan, o.day).first(); auto = a ? a.id : ''; } catch (z) { console.error('m1 void xlAuto', z && z.message); }
    FX7_X = null; }
  return auto ? { ok: true, auto } : { ok: true };
}
/* a voided invoice takes its counter payments with it — layers: fx4 (finance/053) + M4/M5 (FX7_X dropped after every answer) */
async function fx4InvVoid(db, req) {
  const o = await db.prepare('SELECT id, st FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first();
  const r = await finInvVoid(db, req); if (!r || !r.ok || !o) { FX7_X = null; return r; }
  const now = nowIso(), u = await db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — صورتحساب باطل شد' WHERE substr(id, 1, ?) = ? AND st<>'del'`).bind(now, ('iv-' + o.id.slice(0, 36) + '-').length, 'iv-' + o.id.slice(0, 36) + '-').run();
  if (u.meta.changes) { await bump(db).run(); FIN_SYNC_AT = 0; FIN_FP = ''; }
  FX7_X = null; return Object.assign({}, r, { pays: u.meta.changes || 0 });
}

