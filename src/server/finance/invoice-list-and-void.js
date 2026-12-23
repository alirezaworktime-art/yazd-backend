/* finInvVoid (with the M5 layer) is defined in finance/076-m5 */
async function finInvList(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), q = tcut(req.q, 60);
  let sql = 'SELECT * FROM fin_inv WHERE day>=? AND day<=?', a = [from, to];
  if (req.party) { sql = 'SELECT * FROM fin_inv WHERE party=?'; a = [String(req.party)]; }
  if (q && role === 'manager') { sql += ' AND (pname LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', q); }
  else if (q) { sql += ' AND (pname LIKE ? OR nid LIKE ? OR phone LIKE ? OR pfile LIKE ? OR CAST(no AS TEXT)=?)'; a.push('%' + q + '%', '%' + q + '%', '%' + q + '%', '%' + q + '%', q); }
  const { results } = await db.prepare(sql + ' ORDER BY day DESC, no DESC LIMIT 2000').bind(...a).all();
  /* td3 #9 (owner, 2026-12-20): the accountant (and the manager) see the same «بدهکار» / «بستانکار» / «بعداً» of each patient as reception */
  let bal; if ((role === 'accountant' || role === 'manager') && !req.party) { try { const ids = [...new Set(results.map(r => r.plan).filter(p => p && typeof p === 'string' && !p.startsWith('x:')))].slice(0, 300); bal = ids.length ? await rcmBalMap(db, ids) : {}; } catch (e) { console.error('inv badges', e && e.message); } }
  return { ok: true, from, to, bal, items: results.map(r => { const L = parse(r.lines, []); if (role !== 'accountant' && role !== 'manager') L.forEach(l => { delete l.fee; delete l.feeNet; }); if (role === 'manager') { r.phone = ''; r.nid = ''; } return Object.assign(r, { lines: L, fees: role === 'staff' ? undefined : r.fees }); }) };
}

/* a voided invoice takes its counter payments with it: fx4InvVoid (with the M5 layer) is defined in finance/076-m5 */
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
     rebuilt (R3: per invoice). The answer always says how many works of the day no live invoice holds afterwards (left), so nothing goes unbilled silently.
     Days before m1from keep the old rule. */
  let auto = '', left = 0, was = 0, now = 0;
  if (o.by !== 'خودکار' && o.plan && !String(o.plan).startsWith('x:') && isDay(o.day) && o.day >= await m1From(db)) {
    try { await m1Init(db); const R = (await db.prepare(`SELECT id, st, by, m1a FROM fin_inv WHERE plan=? AND day=? AND m1a IS NOT NULL ORDER BY no`).bind(o.plan, o.day).all()).results;
      /* audit2 money R3 (b): src = the record of the automatic invoice this form reduced / voided (still live, or voided by xlAuto: xv) or replaced in
         place (self) — an automatic invoice a person voided by hand has its own record skipped, per invoice; px = a live person's form that later replaced
         that automatic invoice in place holds the record: its lines give only the recorded amounts (the discounts are that form's) */
      let src = null, px = null; for (const v of R) { const m = parse(v.m1a, null); if (!m || !Array.isArray(m.lines)) continue;
        if (v.id === o.id && m.self) { src = m; break; }
        if (!Array.isArray(m.by) || !m.by.includes(o.id)) continue;
        if (v.by === 'خودکار') { if (v.st === 'ok' || m.xv) src = src || m; } else if (v.st === 'ok') px = px || m; }
      /* without src (the form was saved before any automatic invoice, or that invoice is now a person's form): the works no live form holds go on the
         automatic invoice as in R1 (priced from px's record when there is one) — unless the day's latest automatic invoice was voided by a person on purpose
         and none is live: then nothing is rebuilt and the answer counts the works left */
      let go = !!src; if (!src) { const A = await db.prepare(`SELECT st, m1a, note FROM fin_inv WHERE plan=? AND day=? AND by='خودکار' ORDER BY no DESC LIMIT 1`).bind(o.plan, o.day).first();
        go = !(A && A.st === 'void' && !((A.m1a ? parse(A.m1a, null) : null) || {}).xv && !/ — باطل: کارهای روز حذف شد$/.test(String(A.note || ''))); }
      if (go) { const q = `SELECT id, net, lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' ORDER BY no`, b = (await db.prepare(q).bind(o.plan, o.day).all()).results;
        await xlAuto(db, String(o.plan), o.day, req.by, false, src || (px ? { lines: px.lines } : null));
        const c = (await db.prepare(q).bind(o.plan, o.day).all()).results, a = c[c.length - 1];
        /* the answer names the automatic invoice only when it really changed; amounts are its net «قابل پرداخت» (as the invoice list) */
        if (a && JSON.stringify(c.map(v => [v.id, v.lines])) !== JSON.stringify(b.map(v => [v.id, v.lines]))) { auto = a.id; now = Number(a.net) || 0; was = b.reduce((s, v) => s + (Number(v.net) || 0), 0); } }
      { const a = await db.prepare(`SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار'`).bind(o.plan, o.day).first(), q = a ? (parse(a.lines, []) || []).reduce((s, l) => s + (Number(l && l.qty) || 0), 0) : 0;
        left = Math.max(0, (Number(await xlAuto(db, String(o.plan), o.day, req.by, false, { dry: 1 })) || 0) - q); }
    } catch (z) { console.error('m1 void xlAuto', z && z.message); }
    FX7_X = null; }
  const ans = { ok: true }; if (auto) Object.assign(ans, { auto, autoWas: was, autoTotal: now }); if (left) ans.left = left; return ans;
}
/* a voided invoice takes its counter payments with it — layers: fx4 (finance/053) + M4/M5 (FX7_X dropped after every answer) */
async function fx4InvVoid(db, req) {
  const o = await db.prepare('SELECT id, st FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(), pre = o ? 'iv-' + o.id.slice(0, 36) + '-' : '';
  /* a receipt that backs a refund of the file is not deleted (the same rule as payEdit) */
  if (o && o.st !== 'void') for (const z of (await db.prepare(`SELECT plan, SUM(amount) s FROM pays WHERE substr(id, 1, ?) = ? AND st='ok' GROUP BY plan`).bind(pre.length, pre).all()).results) {
    const { rf, short } = await refundCover(db, z.plan, Number(z.s) || 0);
    if (short) { FX7_X = null; return { ok: false, error: (rf ? 'استرداد ثبت‌شده‌ی این بیمار (' + ux2N(rf) + ' تومان) به دریافتِ همین صورتحساب تکیه دارد؛ با ابطال، دریافتی‌ها از آن کمتر می‌شود. اول استرداد را بررسی کنید.' : 'بستانکاری این بیمار به پرونده‌ی دیگری منتقل شده و به دریافتِ همین صورتحساب تکیه دارد؛ اول انتقال را برگردانید.') + ' چیزی تغییر نکرد.' }; } }
  const r = await finInvVoid(db, req); if (!r || !r.ok || !o) { FX7_X = null; return r; }
  const cash = (await db.prepare(`SELECT id, amount, at FROM pays WHERE substr(id, 1, ?) = ? AND kind='cash' AND st<>'del'`).bind(pre.length, pre).all()).results || [];
  const now = nowIso(), u = (await db.batch([...cash.flatMap(p => closedCashOps(db, { [tehranDay(p.at)]: -(Number(p.amount) || 0) }, "EXISTS (SELECT 1 FROM pays WHERE id=? AND st<>'del')", p.id)),
    db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — صورتحساب باطل شد' WHERE substr(id, 1, ?) = ? AND st<>'del'`).bind(now, pre.length, pre)])).pop();
  if (u.meta.changes) { await bump(db).run(); FIN_SYNC_AT = 0; FIN_FP = ''; }
  FX7_X = null; return Object.assign({}, r, { pays: u.meta.changes || 0 });
}
