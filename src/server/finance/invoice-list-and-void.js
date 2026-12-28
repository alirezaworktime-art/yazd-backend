/* the list of invoices, and voiding an invoice with or without its payments */
/* the key of a patient without a file ends with his mobile or national id: x:name:number → x:name */
const hideNumberInOutsideKey = k => typeof k === 'string' && k.startsWith('x:') ? k.replace(/:\d*$/, '') : k;
async function listInvoices(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), q = trimToLength(req.q, 60);
  let sql = "SELECT * FROM fin_inv WHERE st<>'now' AND day>=? AND day<=?", a = [from, to];
  if (req.party) { sql = "SELECT * FROM fin_inv WHERE st<>'now' AND party=?"; a = [String(req.party)]; }
  if (q) { /* the number of the invoice, or its patient as every search finds him (the numbers on the invoice or in his file); the manager only by a whole national id or mobile */
    const Q = parsePatientSearch(q), files = new Map((await readPlanListRows(db)).map(x => [x.id, x])), whole = role === 'manager';
    const all = (await db.prepare(sql.replace('SELECT *', 'SELECT id, no, plan, pname, nid, phone, pfile')).bind(...a).all()).results;
    const found = Q ? all.filter(r => String(r.no) === Q.joined || rankPatientMatch(Q, { name: r.pname, nid: r.nid, phone: r.phone, fno: r.pfile }, whole) || (files.has(r.plan) && rankPatientMatch(Q, files.get(r.plan), whole))) : [];
    sql += ' AND id IN (SELECT value FROM json_each(?))'; a.push(JSON.stringify(found.map(r => r.id))); }
  const { results } = await db.prepare(sql + ' ORDER BY day DESC, no DESC LIMIT 2000').bind(...a).all();
  /* td3 #9 (owner, 2026-12-20): the accountant (and the manager) see the same «بدهکار» / «بستانکار» / «بعداً» of each patient as reception */
  let bal; if ((role === 'accountant' || role === 'manager') && !req.party) { try { const ids = [...new Set(results.map(r => r.plan).filter(p => p && typeof p === 'string' && !p.startsWith('x:')))].slice(0, 300); bal = ids.length ? await loadBalanceBadges(db, ids) : {}; } catch (e) { console.error('inv badges', e && e.message); } }
  const numbers = await loadShownFileNumbers(db, results.map(r => r.plan)); /* file: the number to show; pfile stays the one stored on the invoice */
  if (role === 'accountant' || role === 'manager') { const U = await listUncorrectedInvoices(db, results); results.forEach(r => { if (U[r.id]) r.wkw = JSON.stringify((parseJsonOr(r.wkw, []) || []).concat(U[r.id])); }); }
  return { ok: true, from, to, bal, items: results.map(r => { r.file = getInvoiceFileNumber(r, numbers); const L = parseJsonOr(r.lines, []); if (role !== 'accountant' && role !== 'manager') L.forEach(l => { delete l.fee; delete l.feeNet; }); if (role === 'manager') { r.phone = ''; r.nid = ''; for (const k of ['plan', 'party']) r[k] = hideNumberInOutsideKey(r[k]); } return Object.assign(r, { cr: r.cr ? 1 : 0, lines: L, fees: role === 'staff' ? undefined : r.fees }); }) };
}

/* voids an invoice with a reason; every answer drops the cache OUTSIDE_PLAN_TOTALS */
async function voidInvoice(db, req) {
  const o = await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(); if (!o || o.st !== 'ok') { OUTSIDE_PLAN_TOTALS = null; return { ok: false, error: 'صورتحساب پیدا نشد.' }; }
  const set = await readAccountingSettings(db); if (set.lockDay && o.day <= set.lockDay) { OUTSIDE_PLAN_TOTALS = null; return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' }; }
  if (isCorrectionInvoice(o)) { OUTSIDE_PLAN_TOTALS = null; return { ok: false, error: 'این صورتحساب تفاوت اصلاح یک جلسه در دوره‌ی بسته است و ابطال نمی‌شود؛ خود جلسه را اصلاح کنید.' }; }
  if (!trimToLength(req.note, 200)) { OUTSIDE_PLAN_TOTALS = null; return { ok: false, error: 'علت ابطال را بنویسید.' }; }
  await db.batch([...(o.doc ? buildVoucherVoidStatements(db, o.doc, req.by, req.note) : []), db.prepare(`UPDATE fin_inv SET st='void', note=COALESCE(note,'')||' — باطل: '||? WHERE id=?`).bind(trimToLength(req.note, 200), o.id), ...await prepareDropOfDifference(db, o.id)]);
  OUTSIDE_PLAN_TOTALS = null;
  if (o.by === 'خودکار' && o.plan) try { await initInvoiceLinkColumns(db); await dropPostedDifferences(db, String(o.plan), o.day); } catch (z) { console.error('posted differences', z && z.message); }
  /* audit2 money R1 (#2) + R2: a person's form took work off the day's automatic invoice (reduced or voided it, recorded in m1a: by = that form; or
     the form replaced it in place: self). Voiding the form RESTORES that automatic invoice with its recorded lines, amounts and doctor shares (never
     today's tariff for an unchanged work); what another live form still holds stays there. An automatic invoice a person voided on purpose is never
     rebuilt (R3: per invoice). The answer always says how many works of the day no live invoice holds afterwards (left), so nothing goes unbilled silently.
     Days before m1from keep the old rule. */
  let auto = '', left = 0, was = 0, now = 0;
  if (o.by !== 'خودکار' && o.plan && !String(o.plan).startsWith('x:') && isDay(o.day) && o.day >= await getWorkLinkStartDay(db)) {
    try { await initInvoiceLinkColumns(db); const R = (await db.prepare(`SELECT id, st, by, m1a FROM fin_inv WHERE plan=? AND day=? AND st<>'now' AND m1a IS NOT NULL ORDER BY no`).bind(o.plan, o.day).all()).results;
      /* audit2 money R3 (b): src = the record of the automatic invoice this form reduced / voided (still live, or voided by rebuildAutoInvoice: xv) or replaced in
         place (self) — an automatic invoice a person voided by hand has its own record skipped, per invoice; px = a live person's form that later replaced
         that automatic invoice in place holds the record: its lines give only the recorded amounts (the discounts are that form's) */
      let src = null, px = null; for (const v of R) { const m = parseJsonOr(v.m1a, null); if (!m || !Array.isArray(m.lines)) continue;
        if (v.id === o.id && m.self) { src = m; break; }
        if (!Array.isArray(m.by) || !m.by.includes(o.id)) continue;
        if (v.by === 'خودکار') { if (v.st === 'ok' || m.xv) src = src || m; } else if (v.st === 'ok') px = px || m; }
      /* without src (the form was saved before any automatic invoice, or that invoice is now a person's form): the works no live form holds go on the
         automatic invoice as in R1 (priced from px's record when there is one) — unless the day's latest automatic invoice was voided by a person on purpose
         and none is live: then nothing is rebuilt and the answer counts the works left */
      let go = !!src; if (!src) { const A = await db.prepare(`SELECT st, m1a, note FROM fin_inv WHERE plan=? AND day=? AND by='خودکار' AND st<>'now' AND cr IS NULL ORDER BY no DESC LIMIT 1`).bind(o.plan, o.day).first();
        go = !(A && A.st === 'void' && !((A.m1a ? parseJsonOr(A.m1a, null) : null) || {}).xv && !/ — باطل: کارهای روز حذف شد$/.test(String(A.note || ''))); }
      if (go) { const q = `SELECT id, net, lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' AND cr IS NULL ORDER BY no`, b = (await db.prepare(q).bind(o.plan, o.day).all()).results;
        await rebuildAutoInvoice(db, String(o.plan), o.day, req.by, false, src || (px ? { lines: px.lines } : null));
        for (const oth of listCorrectedOtherServiceSessions(o)) await rebuildAutoInvoice(db, String(o.plan), o.day, req.by, false, null, false, { oth }); /* «سایر خدمات» corrected while this form held them: back at the amount of the session */
        const c = (await db.prepare(q).bind(o.plan, o.day).all()).results, a = c[c.length - 1];
        /* the answer names the automatic invoice only when it really changed; amounts are its net «قابل پرداخت» (as the invoice list) */
        if (a && JSON.stringify(c.map(v => [v.id, v.lines])) !== JSON.stringify(b.map(v => [v.id, v.lines]))) { auto = a.id; now = Number(a.net) || 0; was = b.reduce((s, v) => s + (Number(v.net) || 0), 0); } }
      { const a = await db.prepare(`SELECT lines FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by='خودکار' AND cr IS NULL`).bind(o.plan, o.day).first(), q = a ? (parseJsonOr(a.lines, []) || []).reduce((s, l) => s + (Number(l && l.qty) || 0), 0) : 0;
        left = Math.max(0, (Number(await rebuildAutoInvoice(db, String(o.plan), o.day, req.by, false, { dry: 1 })) || 0) - q); }
    } catch (z) { console.error('m1 void xlAuto', z && z.message); }
    OUTSIDE_PLAN_TOTALS = null; }
  const ans = { ok: true }; if (auto) Object.assign(ans, { auto, autoWas: was, autoTotal: now }); if (left) ans.left = left; return ans;
}
/* a voided invoice takes its counter payments with it */
async function voidInvoiceWithPayments(db, req) {
  const o = await db.prepare('SELECT id, st FROM fin_inv WHERE id=?').bind(String(req.iid || '')).first(), pre = o ? 'iv-' + o.id.slice(0, 36) + '-' : '';
  /* a receipt that backs a refund of the file is not deleted (the same rule as correctPayment) */
  if (o && o.st !== 'void') for (const z of (await db.prepare(`SELECT plan, SUM(amount) s FROM pays WHERE substr(id, 1, ?) = ? AND st='ok' GROUP BY plan`).bind(pre.length, pre).all()).results) {
    const { rf, short } = await refundCover(db, z.plan, Number(z.s) || 0);
    if (short) { OUTSIDE_PLAN_TOTALS = null; return { ok: false, error: (rf ? 'استرداد ثبت‌شده‌ی این بیمار (' + formatPersianNumber(rf) + ' تومان) به دریافتِ همین صورتحساب تکیه دارد؛ با ابطال، دریافتی‌ها از آن کمتر می‌شود. اول استرداد را بررسی کنید.' : 'بستانکاری این بیمار به پرونده‌ی دیگری منتقل شده و به دریافتِ همین صورتحساب تکیه دارد؛ اول انتقال را برگردانید.') + ' چیزی تغییر نکرد.' }; } }
  const r = await voidInvoice(db, req); if (!r || !r.ok || !o) { OUTSIDE_PLAN_TOTALS = null; return r; }
  const cash = (await db.prepare(`SELECT id, amount, at FROM pays WHERE substr(id, 1, ?) = ? AND kind='cash' AND st<>'del'`).bind(pre.length, pre).all()).results || [];
  const now = nowIso(), u = (await db.batch([...cash.flatMap(p => closedCashOps(db, { [tehranDay(p.at)]: -(Number(p.amount) || 0) }, "EXISTS (SELECT 1 FROM pays WHERE id=? AND st<>'del')", p.id)),
    db.prepare(`UPDATE pays SET st='del', upd=?, note=COALESCE(note,'')||' — صورتحساب باطل شد' WHERE substr(id, 1, ?) = ? AND st<>'del'`).bind(now, pre.length, pre)])).pop();
  if (u.meta.changes) { await bumpQueueVersion(db).run(); FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = ''; }
  OUTSIDE_PLAN_TOTALS = null; return Object.assign({}, r, { pays: u.meta.changes || 0 });
}
