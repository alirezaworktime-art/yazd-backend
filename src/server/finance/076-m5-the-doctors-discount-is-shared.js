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
  /* audit2 money R1 (#2) + R2: a person's form took work off the day's automatic invoice (reduced or voided it, recorded in m1a: by = that form; or
     the form replaced it in place: self). Voiding the form RESTORES that automatic invoice with its recorded lines, amounts and doctor shares (never
     today's tariff for an unchanged work); what another live form still holds stays there. An automatic invoice a person voided on purpose is never
     rebuilt. The answer always says how many works of the day no live invoice holds afterwards (left), so nothing goes unbilled silently.
     Days before m1from keep the old rule. */
  let auto = '', left = 0, was = 0, now = 0;
  if (o.by !== 'خودکار' && o.plan && !String(o.plan).startsWith('x:') && isDay(o.day) && o.day >= await m1From(db)) {
    try { await m1Init(db); const R = (await db.prepare(`SELECT id, st, by, m1a FROM fin_inv WHERE plan=? AND day=? AND m1a IS NOT NULL ORDER BY no`).bind(o.plan, o.day).all()).results;
      let src = null; for (const v of R) { const m = parse(v.m1a, null); if (!m || !Array.isArray(m.lines)) continue;
        if (v.id === o.id && m.self) { src = m; break; }
        if (Array.isArray(m.by) && m.by.includes(o.id) && v.by === 'خودکار' && (v.st === 'ok' || m.xv)) src = src || m; }
      const hand = (await db.prepare(`SELECT id, m1a, note FROM fin_inv WHERE plan=? AND day=? AND by='خودکار' AND st='void'`).bind(o.plan, o.day).all()).results.some(v => { const m = v.m1a ? parse(v.m1a, null) : null; return !(m && m.xv) && !/ — باطل: کارهای روز حذف شد$/.test(String(v.note || '')); });
      if (src && !hand) { const b = await db.prepare(`SELECT COALESCE(SUM(total),0) t FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار'`).bind(o.plan, o.day).first();
        was = Number(b && b.t) || 0; await xlAuto(db, String(o.plan), o.day, req.by, false, src);
        const a = await db.prepare(`SELECT id, total FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار'`).bind(o.plan, o.day).first(); auto = a ? a.id : ''; now = a ? Number(a.total) || 0 : 0; }
      { const a = await db.prepare(`SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار'`).bind(o.plan, o.day).first(), q = a ? (parse(a.lines, []) || []).reduce((s, l) => s + (Number(l && l.qty) || 0), 0) : 0;
        left = Math.max(0, (Number(await xlAuto(db, String(o.plan), o.day, req.by, false, { dry: 1 })) || 0) - q); }
    } catch (z) { console.error('m1 void xlAuto', z && z.message); }
    FX7_X = null; }
  const ans = { ok: true }; if (auto) Object.assign(ans, { auto, autoWas: was, autoTotal: now }); if (left) ans.left = left; return ans;
}
/* a voided invoice takes its counter payments with it — layers: fx4 (finance/053) + M4/M5 (FX7_X dropped after every answer) */
async function fx4InvVoid(db, req) {
  const o = await db.prepare('SELECT id, st FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first();
  const r = await finInvVoid(db, req); if (!r || !r.ok || !o) { FX7_X = null; return r; }
  const now = nowIso(), u = await db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — صورتحساب باطل شد' WHERE substr(id, 1, ?) = ? AND st<>'del'`).bind(now, ('iv-' + o.id.slice(0, 36) + '-').length, 'iv-' + o.id.slice(0, 36) + '-').run();
  if (u.meta.changes) { await bump(db).run(); FIN_SYNC_AT = 0; FIN_FP = ''; }
  FX7_X = null; return Object.assign({}, r, { pays: u.meta.changes || 0 });
}

