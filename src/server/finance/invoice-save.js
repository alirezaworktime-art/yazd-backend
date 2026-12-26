/* saving an invoice (visit bill): checks, prices, links to recorded works, the voucher and the payments */
/* in this order: the lines of an automatic invoice are prepared (typed prosthesis amounts, typed re-implant tariffs, the plan's discounts; an error in one
   of them is only logged); the amounts and the closed cash day are checked and the payments mapped; the invoice, its document and the payments are written;
   then the cache OUTSIDE_PLAN_TOTALS is dropped and card transfers are fixed. */
const CLOSED_DAY_INVOICE_MARK = Symbol('closedDayInvoice'); /* the row beside a closed day: no voucher, no closed-period refusal (countClosedDayInvoice) */
/* the voucher of an invoice: patient, discounts, income by kind, parts, doctor shares */
function listInvoiceVoucherLines(c, party, pname) {
  const inc = {}; c.lines.forEach(l => { const a = l.cat === 's' ? '4101' : l.cat === 'p' ? '4102' : '4105'; inc[a] = (inc[a] || 0) + l.amt; });
  const L = [];
  if (c.net > 0) L.push({ acc: '1106', dr: c.net, party, pname }); else if (c.net < 0) L.push({ acc: '1106', cr: -c.net, party, pname });
  if (c.discC + c.discD) L.push({ acc: '4201', dr: c.discC + c.discD, note: 'تخفیف کلینیک ' + c.discC + ' / پزشک ' + c.discD });
  Object.keys(inc).forEach(a => L.push({ acc: a, cr: inc[a] }));
  if (c.parts) L.push({ acc: '4103', cr: c.parts, note: 'فروش قطعات' });
  const fee = {}, fp = l => l.sp || l.payee; /* td4 #8: a clinic-income line's share is the doctor's (sp) */ c.lines.forEach(l => { if (l.feeNet > 0) fee[fp(l)] = (fee[fp(l)] || 0) + l.feeNet; });
  Object.keys(fee).forEach(pid => { const z = c.lines.find(l => fp(l) === pid) || {}, nm = (z.sp ? z.spn : z.pname) || ''; L.push({ acc: '5101', dr: fee[pid], party: 'd:' + pid, pname: nm }, { acc: '2103', cr: fee[pid], party: 'd:' + pid, pname: nm }); });
  return L; }
async function saveInvoice(db, req, role) {
  if ((role === 'staff' || role === 'consultant') && req && req.by === 'خودکار') req = Object.assign({}, req, { by: role === 'staff' ? 'منشی' : 'مشاور' }); /* audit2 #4: only the server writes «خودکار» */
  try { if (req && req.inv && typeof req.inv === 'object') { delete req.inv.gdT; delete req.inv.cd; delete req.inv.kept; } } catch (e) { } /* audit2 money R2: gdT is written by pk1 only; td2 #8: cd by the td2 part only */
  /* pk4: the automatic invoice drops the price — put the typed amount of a prosthesis session (or 0 for a redo) back */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && Array.isArray(x.lines)) x.lines.forEach(l => { const m = /#pk4:amt=(\d+)/.exec(String(l && l.why || '')); if (m) { const a = Number(m[1]), q = Math.max(1, Number(l.qty) || 1); l.price = Math.round(a / q); l.amtFix = a; if (!a) l.fee0 = 1; } }); } catch (e) { console.error('pk4 finInvSave', e && e.message); }
  /* pk2: the automatic invoice drops the price — put the typed re-implant tariff back by tooth */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:') && Array.isArray(x.lines) && x.lines.some(l => l && /#pk2:/.test(String(l.why || '')))) {
    const o = await getRow(db, x.plan); const sg = o ? (parseJsonOr(o.surg, {}) || {}) : {}, R = listReimplantsOfDay(sg, isDay(x.day) ? x.day : tehranDay());
    x.lines.forEach(l => { const z = reimplantOfLine(R, l); if (z && (l.price === '' || l.price === undefined)) { l.price = z.rp; l.qty = 1; l.fee0 = 1; } }); } } catch (e) { console.error('pk2 finInvSave', e && e.message); }
  /* what this day's automatic invoice replaces does not count beside it: the differences posted for the day and, for the row beside a closed day, the invoice recorded there */
  const otherDays = req && req._cdOnly ? '?<>1' : `NOT (by='خودکار' AND CASE WHEN cr IS NULL THEN ${req && req[CLOSED_DAY_INVOICE_MARK] ? 'day' : "''"} ELSE json_extract(cr,'$.day') END=?)`;
  /* pk1: the surgical guide line gets the consultant's price, and what is left of the consultant's global discount goes on the automatic invoice:
     each share of it on its own services (generalDiscountLeftByPart), so the surgery day does not hold the discount of crowns, nor a second delivery that of the plan, and each part is
     off the shares of its own doctors (divideGeneralDiscount); a file with surgery recorded before that count, or without surgery, keeps the whole discount as one pool (fileCountsDiscountByPart) */
  let gdOfSurgery = null; /* the part of the general discount that is of the invoice's surgery services, a part the crowns' invoices hold too (null: not worked out here) */
  let shareHeldByCrowns = 0; /* the whole surgery share of the plan's discount, when the crowns' invoices hold a part of it */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:')) {
    const o = await getRow(db, x.plan), d = o ? (parseJsonOr(o.data, {}) || {}) : {}; const g = o && !req._cdOnly ? readGlobalDiscount(d) : null, sg = o ? readSurgicalGuide(d) : null, byPart = !!o && fileCountsDiscountByPart(parseJsonOr(o.surg, null));
    if (sg && Array.isArray(x.lines)) { const sid = await findOrCreateSurgicalGuideService(db); x.lines.forEach(l => { if (l && l.svc === sid && (l.price === '' || l.price === undefined)) { l.price = sg.a; l.qty = sg.n; } }); }
    const holds = v => Number(v.gdT) || String(v.note || '').includes(GLOBAL_DISCOUNT_LABEL);
    if (g) { const c = await calculateInvoice(db, Object.assign({}, x, { discC: 0, discD: 0 })); if (!c.err && c.lines && c.lines.length) {
      await initInvoiceLinkColumns(db); const all = (await db.prepare(`SELECT id, day, discC, discD, note, by, gdT, cr, lines, (${otherDays}) other FROM fin_inv WHERE plan=? AND st='ok' ORDER BY day, no`).bind(x.day, x.plan).all()).results.map(v => Object.assign(v, { own: !v.other || v.id === x.id })), others = all.filter(v => !v.own && holds(v)); /* audit2 #2 + review: every live invoice that kept the discount counts, whoever wrote it and on any day */
      /* audit2 money R2 (#11): only the global discount itself counts (gdT) — a person's own extra clinic / doctor discount on that invoice never uses up
         the consultant's discount; an older invoice without gdT keeps the old count (its whole discount) */
      const held = v => v.gdT !== null && v.gdT !== undefined && v.gdT !== '' ? getInvoiceGlobalDiscount(v) : (Number(v.discC) || 0) + (Number(v.discD) || 0);
      const used = others.reduce((a, v) => a + held(v), 0), left = Math.max(0, g.amt - Math.max(0, used));
      const sh = byPart ? readGlobalDiscountShares(d, g.amt) : null, CK = await clinicIncomeKeys(db, x.plan), beside = listSessionsBesideCrowns(o, !sh); let parts, onS = null, onP = 0;
      if (sh) { const surg = parseJsonOr(o.surg, null), S = listDiscountedServices(c.lines, 's', CK), C = listDiscountedServices(c.lines, 'p', CK, beside), sum = L => L.reduce((a, l) => a + l.amt, 0), own = sum(S);
        const books = async () => all.filter(v => !v.own).reduce((a, v) => a + sumDiscountedServices(parseJsonOr(v.lines, []), 's', CK), own);
        const room = generalDiscountLeftByPart(sh, d, await listHeldDiscountByDay(db, o, all.map(v => Object.assign(v, { held: holds(v) ? held(v) || 0 : 0 }))), { s: own, p: sum(C) }, await discountAboveSurgeryWork(db, d, surg, sh.S, books));
        onS = Math.min(left, room.S, own); onP = Math.min(room.onP, own - onS); parts = [[onS, S], [Math.min(left - onS, room.P), C]]; }
      else parts = [[left, c.lines.filter(l => !beside.has(prosthesisSessionOfWork(l.wk)))]];
      const { dC, dD, lines: kept } = divideGeneralDiscount(g.w, c.lines, parts); x.kept = kept;
      x.discC = dC; x.discD = dD; x.gdT = dC + dD; if (onS !== null) { gdOfSurgery = onS + onP; if (onP) shareHeldByCrowns = sh.S; } const base = String(x.note || '').replace(new RegExp(' · ' + GLOBAL_DISCOUNT_LABEL + '[^·]*'), '').trim();
      x.note = dC + dD > 0 ? (base ? base + ' · ' : '') + GLOBAL_DISCOUNT_LABEL + (g.why ? ' (' + g.why + ')' : '') + ': ' + (dC + dD) : base; } }
    /* the plan has no general discount (any more: taken off by a later confirmation): what this automatic invoice recorded of one (gdT) is not passed on
       with its discounts; first off the doctor's part, which only that discount gives, the rest off the clinic's. Only on a file whose surgery was recorded
       since the count by part: an earlier file's invoice keeps what it recorded */
    else if (o && byPart && !req._cdOnly && x.id) { await initInvoiceLinkColumns(db); const v = await db.prepare("SELECT gdT FROM fin_inv WHERE id=? AND by='خودکار' AND st IN ('ok','now')").bind(String(x.id)).first(), t = v ? Math.max(0, Number(v.gdT) || 0) : 0;
      if (t > 0) { const dD = Math.min(parseNonNegativeAmount(x.discD), t); x.discD = parseNonNegativeAmount(x.discD) - dD; x.discC = Math.max(0, parseNonNegativeAmount(x.discC) - (t - dD));
        x.note = String(x.note || '').replace(new RegExp('(^| · )' + GLOBAL_DISCOUNT_LABEL + '[^·]*'), '').replace(/^ · /, '').trim(); } } } } catch (e) { console.error('pk1 finInvSave', e && e.message); }
  /* td2 #8 (owner, 2026-12-17): the 5% cash discount of a patient who paid the surgery part 100% cash is a negative «تخفیف نقدی» row of the automatic
     invoice — part of its clinic discount (doctor shares untouched), so the invoices add up to what the patient paid. Taken of the surgery services of the
     invoice (less the consultant's global discount on it), cumulative over the plan's live invoices: all invoices together hold the page's rounded
     discount of all their surgery amounts (one plan, one rounding); rebuildAutoInvoice passes the clinic discount without the invoice's old cash discount. A recorded
     automatic invoice without it gets it only from the manager's rebuild or when the discount is given or changed (_cdOnly, cashDiscountInvoices); a new one, or one that holds it, always —
     and one with no surgery work in it so far (the crowns' impression was recorded first that day): its first surgery work is as on a new one. */
  try { const x = req && req.inv; if (req && req.by === 'خودکار' && x && x.plan && !String(x.plan).startsWith('x:')) { await initInvoiceLinkColumns(db);
    const o0 = x.id ? await db.prepare('SELECT cd, gdT, lines FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null, noSurgeryYet = o0 && !(parseJsonOr(o0.lines, []) || []).some(l => l && (l.cat === 's' || isOtherServiceLine(l)));
    if (req._cdOnly && o0) x.gdT = o0.gdT; /* only the cash discount changes: the consultant's global discount stays as recorded */
    if (!o0 || o0.cd || noSurgeryYet || req._cdRe || req._cdOnly) { const P = await getPlanCashDiscountTerms(db, x.plan);
      x.note = String(x.note || '').replace(CASH_DISCOUNT_NOTE_PATTERN, '').trim();
      if (P && !(req[CLOSED_DAY_INVOICE_MARK] && P.cap !== null) /* the discount given on the file: never in the count of a closed day (countUnbookedDiscount) */) { const c = await calculateInvoice(db, Object.assign({}, x, { discC: 0, discD: 0 })); if (!c.err) { const CK = await clinicIncomeKeys(db, String(x.plan));
        const file = P.cap !== null, sumOf = L => file ? surgeryDiscountLines(L, CK) : L.filter(l => (l.cat === 's' || (P.oth && isOtherServiceLine(l))) && (P.heal || !isHealingDepositLine(l, CK))).reduce((a, l) => a + (Number(l.amt) || 0), 0), sb = sumOf(c.lines);
        const oth = ((await db.prepare("SELECT cd, lines FROM fin_inv WHERE plan=? AND st='ok' AND cd IS NOT NULL AND id<>? AND " + otherDays).bind(x.plan, String(x.id || ''), x.day).all()).results || []).map(v => Object.assign({}, parseJsonOr(v.cd, null), { lines: v.lines }));
        /* the surgery share is left out of the discounted amounts once: what the other invoices left out already is not left out here again */
        if (req._cdOnly && P.oth && gdOfSurgery === null) gdOfSurgery = await surgeryPartOfHeldDiscount(db, String(x.plan), Number(x.gdT) || 0, c.lines, CK); /* a day with crowns: their share of the general discount is not of the surgery */
        if (P.gdS != null) { gdOfSurgery = Math.min(P.gdS, Number(x.gdT) || 0); shareHeldByCrowns = P.gdS; } /* an earlier file: its surgery invoices hold the crowns' share too */
        if (shareHeldByCrowns) gdOfSurgery = Math.min(gdOfSurgery, Math.max(0, shareHeldByCrowns - oth.reduce((s, v) => s + sumOf(parseJsonOr(v.lines, []) || []) - (Number(v.b) || 0), 0)));
        /* the discount given on the file: its amount is the file's (the consultant's discount, less its prosthesis part, is off it already), less what was posted apart (cdd) */
        const of = req._cdOnly && P.oth && o0 && parseJsonOr(o0.cd, null), base = file ? sb : of && !of.f ? Number(of.b) || 0 /* the services and the general discount on them are as recorded, so is what the 5% is taken of */ : Math.max(0, sb - Math.min(sb, Math.max(0, gdOfSurgery !== null ? gdOfSurgery : Number(x.gdT) || 0))), cap = file ? Math.max(0, P.cap - Math.max(0, await readPostedDiscount(db, String(x.plan)))) : 0;
        if (base > 0) {
          const oa = oth.reduce((s, v) => s + (Number(v.a) || 0), 0), ob = oth.reduce((s, v) => s + (Number(v.b) || 0), 0);
          let cum = roundCashDiscount(P.pay, (ob + base) * P.pct / 100); if (file) cum = Math.min(cum, cap);
          const room = Math.max(0, c.total - parseNonNegativeAmount(x.discC) - parseNonNegativeAmount(x.discD)), a = Math.max(0, Math.min(room, cum - oa));
          x.cd = Object.assign({ a, b: base, p: P.pct }, file ? { f: 1 } : {}); if (a > 0) { x.discC = parseNonNegativeAmount(x.discC) + a; x.note = (x.note ? x.note + ' · ' : '') + 'تخفیف نقدی ' + P.pct + '٪: ' + a; } }
        /* nothing to take it of yet (the general discount covers the services, only healings): the invoice still says that it follows this discount, so the day's next session gets it */
        else if (!file && c.lines.some(l => l.cat === 's')) x.cd = { a: 0, b: 0, p: P.pct }; } } } } } catch (e) { console.error('td2 cd finInvSave', e && e.message); }
  /* M5 / M7 */
  await ensurePaymentMigrations(db); const x = req.inv || {};
  const e = findAmountError(x.pays, 'دریافت') || getAmountError(x.discC, 'تخفیف کلینیک') || getAmountError(x.discD, 'تخفیف پزشک') || getAmountError(x.parts, 'فروش قطعات'); if (e) return { ok: false, error: e };
  const P = Array.isArray(x.pays) ? x.pays.filter(p => p && p.amount) : [];
  if (P.length && role !== 'accountant' && await isCashDayClosed(db, tehranDay())) return { ok: false, error: getClosedCashDayMessage(tehranDay()) };
  for (const p of P) if (p.kind === 'card' && !p.pos && !CLINIC_CARD_ACCOUNTS.includes(p.acct)) return { ok: false, error: 'کارتخوان (یا حساب کارت‌به‌کارت) را انتخاب کنید.' };
  const pays = []; for (const p of (Array.isArray(x.pays) ? x.pays : [])) pays.push(await mapCardTransferAccount(db, dropCardTransferMark(p)));
  let MOVED = null; /* audit2 money W1 R2: the old day / patient of a person's form that was moved (its automatic invoice is rebuilt after the save) */
  const out = await (async req => { /* the invoice itself; it works on a copy of the request whose pays are the mapped ones */
  const x = req.inv || {}, set = await readAccountingSettings(db), day = isDay(x.day) ? x.day : ''; let SUG = null; await initInvoiceLinkColumns(db);
  if (!day) return { ok: false, error: 'تاریخ صورتحساب را درست بنویسید.' };
  let plan = trimToLength(x.plan, 60), pname = trimToLength(x.pname, 120);
  if (plan) { const o = await getRow(db, plan); if (!o) return { ok: false, error: 'بیمار پیدا نشد.' }; pname = o.name || pname; }
  else { if (!pname) return { ok: false, error: 'نام بیمار را بنویسید.' }; plan = 'x:' + normalizeName(pname).slice(0, 40) + ':' + String(x.phone || x.nid || '').replace(/[^\d]/g, '').slice(-10); }
  /* audit2 money W1 R2: a retried save of a new form (same sendId, the first answer lost) is answered «already saved» before any check — the stored
     first save must never count against its own retry (work-link quantity) */
  if (!x.id && x.sendId && await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(trimToLength(x.sendId, 60)).first()) {
    const pre = 'iv-' + trimToLength(x.sendId, 60).slice(0, 36) + '-', e = await findResentInvoicePaymentConflict(db, collectInvoiceFormPayments(x, req.by, i => pre + i), pre, true); if (e) return { ok: false, error: e };
    return { ok: true, id: trimToLength(x.sendId, 60), dup: true }; }
  /* audit2 money W1 R2: a person's form moved to another day or patient. Its links belong to the works of its old day, so a move with any link or free
     mark is refused (never re-linked silently to a same-named work of the new day); a move without links is allowed and the old day's automatic
     invoice is rebuilt after the save (at the end of this function), so nothing of the old day is left unbilled */
  if (x.id && req.by !== 'خودکار') { const o1 = await db.prepare('SELECT day, plan, m1a, st, cr FROM fin_inv WHERE id=?').bind(String(x.id)).first();
    if (o1 && (o1.st === 'now' || isCorrectionInvoice(o1))) return { ok: false, error: 'این صورتحساب تفاوت اصلاح یک جلسه در دوره‌ی بسته است و دستی ویرایش نمی‌شود؛ خود جلسه را اصلاح کنید.' };
    if (o1 && (o1.day !== day || o1.plan !== plan)) { const m = o1.m1a ? parseJsonOr(o1.m1a, null) : null; MOVED = { day: o1.day, plan: o1.plan, rec: m && Array.isArray(m.lines) ? m.lines : [] };
      if ((Array.isArray(x.lines) ? x.lines : []).some(l => l && l.wk) || (Array.isArray(x.fr) ? x.fr : []).some(z => z && z.wk && parseQuantity(z.qty) > 0))
        return { ok: false, error: (o1.day !== day ? 'تاریخ' : 'بیمارِ') + ' این صورتحساب عوض شده ولی ردیف‌هایش به کارهای ثبت‌شده‌ی همان روز قبلی وصل‌اند (یا علامت «رایگان» دارد). برای روز دیگر صورتحساب تازه ثبت کنید؛ اگر واقعاً باید جابه‌جا شود، اول همه‌ی ردیف‌ها را «بدون کار (خدمت اضافه)» کنید و علامت‌های رایگان را بردارید.' }; } }
  if (role === 'staff' || role === 'consultant') { /* audit2 #4 (raw 37): reception / consultant write only today's form; of a recorded invoice only today's
       automatic one of the same patient and day. Each line's price is the recorded one (same service; its amount too when the quantity is unchanged) or
       the tariff — never the request's; only a service without a tariff (price 0, e.g. «خدمات ۳») takes the typed amount. */
    const td = tehranDay(); if (day !== td) return { ok: false, error: 'صورتحساب روزهای دیگر را فقط حسابدار ثبت یا ویرایش می‌کند.' };
    const o0 = x.id ? await db.prepare('SELECT by, day, plan, lines FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
    if (o0 && (o0.by !== 'خودکار' || o0.day !== td || o0.plan !== plan)) return { ok: false, error: 'ویرایش صورتحساب ثبت‌شده فقط با حسابدار است.' };
    const SV = {}; (await db.prepare('SELECT id, price FROM fin_svc').all()).results.forEach(r => { SV[r.id] = Number(r.price) || 0; });
    const rec = o0 ? (parseJsonOr(o0.lines, []) || []).filter(Boolean) : [], q0 = v => Math.max(0, Math.min(999, Number(String(v).replace(/[^\d.]/g, '')) || 0));
    /* audit2 M1 review: a service the server prices itself (guide, re-implant, prosthesis session: ids svpk*, tariff 0) is never free-priced — it takes the
       price of today's suggestion line of the same service, and without one only the accountant records it */
    try { SUG = plan.startsWith('x:') ? null : await suggestInvoice(db, { id: plan, day }); } catch (e) { SUG = null; }
    const sl = ((SUG && SUG.lines) || []).filter(Boolean).slice(); let bad = '';
    /* audit2 money W1 R2: on a day >= m1from a line takes only the recorded line of its own work (the same link, or both without one) — never the
       recorded price of another work of the same service and doctor */
    const M1S = day >= await getWorkLinkStartDay(db);
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => { if (!l || typeof l !== 'object') return l; const same = z => !M1S || String(z.wk || '') === String(l.wk || ''); let i = rec.findIndex(z => z.svc === l.svc && z.payee === l.payee && same(z)); if (i < 0) i = rec.findIndex(z => z.svc === l.svc && same(z));
      if (i >= 0) { const z = rec.splice(i, 1)[0]; return Object.assign({}, l, { price: z.price, amtFix: q0(l.qty) === Number(z.qty) ? z.amt : undefined }); }
      if (SV[l.svc] > 0) return Object.assign({}, l, { price: '', amtFix: undefined });
      if (/^svpk/.test(String(l.svc || ''))) { const k = sl.findIndex(z => z.svc === l.svc); if (k < 0) { bad = bad || String(l.svc); return l; } const z = sl.splice(k, 1)[0];
        const pz = z.price !== undefined && z.price !== '' ? Number(z.price) || 0 : 0, mz = /#pk4:amt=(\d+)/.exec(String(z.why || '')), az = z.amtFix !== undefined && z.amtFix !== '' ? Number(z.amtFix) : mz ? Number(mz[1]) : NaN;
        return Object.assign({}, l, { price: pz, amtFix: Number.isFinite(az) && q0(l.qty) === Number(z.qty) ? az : undefined }); }
      return l; });
    if (bad) return { ok: false, error: 'این خدمت را سامانه از کار انجام‌شده قیمت می‌گذارد؛ ثبت آن بدون کار امروز فقط با حسابدار است.' };
    /* audit2 M1 review: the discounts stay the recorded ones; only the 5% cash discount the owner allows reception can be added on top */
    { const cap = (o0 ? (await db.prepare('SELECT discC, discD FROM fin_inv WHERE id=?').bind(String(x.id)).first()) : null) || { discC: 0, discD: 0 }, c0 = await calculateInvoice(db, x); /* the discounts as the invoice will store them */
      const lim = (Number(cap.discC) || 0) + (Number(cap.discD) || 0) + (c0.err ? 0 : Math.round((c0.total || 0) * 0.05)), dd = c0.err ? 0 : (Number(c0.discC) || 0) + (Number(c0.discD) || 0);
      if (dd > lim) return { ok: false, error: 'تخفیف بیش از ۵٪ نقدی را فقط حسابدار ثبت می‌کند.' }; } }
  if (role === 'staff' || role === 'consultant') { let z = new Set(); try { const sg = plan.startsWith('x:') ? null : (SUG || await suggestInvoice(db, { id: plan, day })); z = new Set(((sg && sg.lines) || []).filter(l => l && l.fee0).map(l => l.svc)); } catch (e) { }
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => Object.assign({}, l, { feeFix: undefined, fee0: l && z.has(l.svc) ? 1 : 0 })); }
  /* audit2 money W1 (owner decision): a person's form on a day >= m1from links each line to one recorded work of that plan and day (wk) or to none
     (an extra service). The server checks every link against the works of the day (an unknown / gone work is refused), the quantity against what the
     other live forms of the day hold, and keeps the works removed on purpose as free (fr). The page's own wkn / ref and any other stored field are
     never taken from the request. Days before m1from: no links (as before). */
  let FR = null; const WKON = req.by !== 'خودکار' && !plan.startsWith('x:') && day >= await getWorkLinkStartDay(db);
  if (req.by !== 'خودکار') {
    x.lines = (Array.isArray(x.lines) ? x.lines : []).map(l => { if (!l || typeof l !== 'object') return l; const z = Object.assign({}, l); delete z.wkn; delete z.wkp; delete z.wkc; /* audit2 money W6 / W7: only rebuildAutoInvoice records wkp and wkc */ if (WKON) delete z.ref; if (!WKON || typeof z.wk !== 'string' || !z.wk) delete z.wk; return z; });
    if (WKON) {
      let sg = null; try { sg = SUG || await suggestInvoice(db, { id: plan, day }); } catch (e) { sg = null; }
      if (!sg || !sg.ok) return { ok: false, error: 'کارهای ثبت‌شده‌ی این روز خوانده نشد؛ دوباره امتحان کنید.' };
      const W = {}; (sg.lines || []).forEach(l => { if (l && l.wk && Number(l.qty) > 0) W[l.wk] = l; }); await keepClinicOnlyWorks(db, x.lines, W);
      const say = k => { const t = /^t:([^#@]+)/.exec(k); return t ? 'دندان ' + t[1] : /^w:/.test(k) ? 'کار امروز' : 'خدمت'; };
      const me = String(x.id || trimToLength(x.sendId, 60) || ''), oth = (await db.prepare(`SELECT id, no, lines, fr FROM fin_inv WHERE plan=? AND day=? AND st='ok' AND by<>'خودکار' ORDER BY no`).bind(plan, day).all()).results.filter(v => v.id !== me);
      /* audit2 money W5 (defect 2): what the other forms hold includes the units their extra units cover on a sibling work (coverSiblingWorks) — so a unit
         already held that way is never linked (billed) a second time */
      const HA = {}; oth.forEach(v => forEachHeldWork(v, (k, n) => { HA[k] = (HA[k] || 0) + n; })); const WQ = {}; Object.keys(W).forEach(k => { WQ[k] = Number(W[k].qty) || 0; });
      { const o0 = x.id ? await db.prepare('SELECT lines FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null; assignInvoiceLineKeys(x.lines, o0 ? parseJsonOr(o0.lines, []) || [] : []); } /* audit2 money W11: each linked line's own key (W17: before the placement below) */
      /* audit2 money W16 (CV): an extra unit covers the sibling that does the tooth it was recorded for (the ledger: a unit of k on a tooth k no longer does).
         W17 (D2): the ledger as this save will leave it (previewWorkUnitsAfterSave) and only the units the OTHER forms hold — the forms whose extra units HA counts */
      const PL = await previewWorkUnitsAfterSave(db, plan, day, x, oth, sg), OI = new Set(oth.map(v => String(v.id)));
      /* W20 (owner policy P1 / P2): the other forms' extra held units (placeUnitsByTooth HW, the placement this save leaves) cover only the exact tooth; a work's
         held units are only those its forms hold for its own teeth — an extra unit of another form (its tooth taken out) never blocks a done tooth */
      const HWO = (PL ? PL.HW : []).filter(w => OI.has(getFormIdOfHolder(w.h))), HOI = HWO.filter(w => w.j);
      const CV = coverSiblingWorks(WQ, HA, j => !hasTypedPrice(W[j]), k => HOI.filter(x => x.k === k).map(x => x.j), k => HWO.filter(w => w.k === k).length), held = {}; Object.keys(W).forEach(k => { const n = (CV.rep[k] || 0) + (CV.cov[k] || 0); if (n) held[k] = n; });
      const mine = {}; let bad = '';
      x.lines.forEach(l => { if (bad || !l || !l.wk) return; const w = W[l.wk]; if (!w) { bad = 'یک ردیف به کاری پیوند خورده که در کارهای ثبت‌شده‌ی این بیمار در این روز نیست (' + say(l.wk) + '). کار درست را از فهرست «کار» انتخاب کنید یا «بدون کار (خدمت اضافه)» را بزنید.'; return; }
        l.wkn = w.wkn; if (l.svc) mine[l.wk] = (mine[l.wk] || 0) + parseQuantity(l.qty); });
      if (bad) return { ok: false, error: bad };
      /* audit2 money W1 R2: a free mark is a 100% discount on that work — only the accountant (or the manager) sets one; reception and the consultant
         remove a linked line back to the automatic invoice only */
      if (role !== 'accountant' && role !== 'manager' && (Array.isArray(x.fr) ? x.fr : []).some(z => z && typeof z === 'object' && parseQuantity(z.qty) > 0)) return { ok: false, error: 'علامت «رایگان» (کار بدون هزینه) را فقط حسابدار می‌گذارد؛ ردیف را با «برگشت به صورتحساب خودکار» بردارید.' };
      const F = {}; for (const z of (Array.isArray(x.fr) ? x.fr : []).slice(0, 80)) { if (!z || typeof z !== 'object') continue; const k = String(z.wk || ''), n = parseQuantity(z.qty); if (!n) continue;
        if (!W[k]) return { ok: false, error: 'کاری که «رایگان» علامت خورده (' + say(k) + ') در کارهای ثبت‌شده‌ی این روز نیست؛ علامت آن را بردارید.' }; F[k] = (F[k] || 0) + n; mine[k] = (mine[k] || 0) + n; }
      /* audit2 money W20 (owner policy P2): a form that ALREADY holds more units of a work than are free (a tooth taken out of the work or given to another
         assistant after the form was saved — it keeps billing them, with a lasting warning) may be saved again keeping or lowering that quantity; a save
         that adds such an extra unit is refused */
      const OM = {}; if (x.id) { const o1 = await db.prepare('SELECT by, lines, fr FROM fin_inv WHERE id=?').bind(String(x.id)).first(); if (o1 && o1.by !== 'خودکار') forEachHeldWork(o1, (k, n) => { OM[k] = (OM[k] || 0) + n; }); }
      /* audit2 money W21 (verifier round 20) / W23 (owner policy P1', fixes the W20 «too strict» check): XA — this form's held units that stand for no
         tooth of their own work in the placement this save leaves (previewWorkUnitsAfterSave HW, an identity cover included); XN / XO — its ORPHAN held units (previewUnitPlacement orf: the
         tooth no longer done in its work, covering nothing) after / before the save, on the same ledger. A save is refused only when it INCREASES the number
         of this form's orphans of a work (XN > XO) — a raise that takes a free done tooth while an existing orphan stays is accepted — or when it holds more
         units for the work's own teeth than are free (mine − XA > cap) */
      const XA = {}, XN = {}, XO = {}; if (PL) { PL.HW.forEach(w => { if (getFormIdOfHolder(w.h) !== PL.me) return; XA[w.k] = (XA[w.k] || 0) + 1; if (w.orf) XN[w.k] = (XN[w.k] || 0) + 1; });
        if (PL.old && PL.old.by !== 'خودکار') { const VO = await previewUnitPlacement(db, PL.LG, sg, collectFormUnitHolders(PL.srt(PL.O.concat([{ h: PL.me, no: PL.myNo, lines: parseJsonOr(PL.old.lines, []) || [], fr: parseJsonOr(PL.old.fr, []) || [] }]))), { plan, day });
          VO.P.HW.forEach(w => { if (getFormIdOfHolder(w.h) === PL.me && w.orf) XO[w.k] = (XO[w.k] || 0) + 1; }); } }
      for (const k of Object.keys(mine)) { const w = W[k], all = Number(w.qty) || 0, cap = Math.max(0, all - (held[k] || 0)), xa = XA[k] || 0;
        if ((XN[k] || 0) > (XO[k] || 0)) return { ok: false, error: '«' + w.wkn + '»: با این ذخیره صورتحساب ' + (XN[k] || 0) + ' واحدِ ثبت‌شده از این کار را نگه می‌دارد که دندانش دیگر در این کار انجام نشده (پیش از این ذخیره ' + (XO[k] || 0) + ' واحد؛ این کار ' + all + ' واحد دارد'
          + (held[k] ? '؛ بعضی در صورتحساب دیگری از همین روز' : '') + '). تعداد را کم کنید یا کار درست را از فهرست «کار» انتخاب کنید.' };
        if (mine[k] - xa > cap && mine[k] > (OM[k] || 0)) { const g = getSiblingWorkGroup(k), sib = g ? Object.keys(W).find(j => j !== k && getSiblingWorkGroup(j) === g && (Number(W[j].qty) || 0) - (held[j] || 0) - (mine[j] || 0) > 0) : ''; /* audit2 money W5: the doer changed in the session */
          return { ok: false, error: 'تعداد «' + w.wkn + '» در این صورتحساب (' + mine[k] + (xa ? '، از جمله ' + xa + ' واحد که دندانش دیگر در این کار نیست' : '') + ') بیشتر از تعداد آزاد این کار است (' + cap + ' از ' + all + (held[k] ? '؛ بقیه در صورتحساب دیگری از همین روز' : '') + (OM[k] ? '؛ این صورتحساب پیش‌تر ' + OM[k] + ' واحد آن را داشت' : '') + ').' + (sib ? ' دستیار یا پزشکِ این کار در جلسه عوض شده؛ واحد اضافه را در فهرست «کار» به «' + W[sib].wkn + '» بدهید.' : '') }; } }
      const FA = Object.keys(F).map(k => ({ wk: k, qty: F[k], wkn: W[k].wkn })); FR = FA.length ? JSON.stringify(FA) : null;
      await priceFormLinesFromWorkUnits(db, plan, day, x, W, oth, PL); } }
  /* a save that leaves the lines and the doctors' discount as they are recorded (a person's form, only the cash discount) keeps each doctor's part of it */
  if (x.id && !x.kept && (req.by !== 'خودکار' || req._cdOnly)) { const v = await db.prepare('SELECT lines FROM fin_inv WHERE id=?').bind(String(x.id)).first(); x.kept = v ? parseJsonOr(v.lines, null) : null; }
  const c = await calculateInvoice(db, x); if (c.err) return { ok: false, error: c.err };
  if (!c.lines.length && !c.parts && !FR) return { ok: false, error: 'دست‌کم یک خدمت یا فروش قطعه وارد کنید.' };
  const old = x.id ? await db.prepare('SELECT * FROM fin_inv WHERE id=?').bind(String(x.id)).first() : null;
  if (x.id && !old) return { ok: false, error: 'صورتحساب پیدا نشد.' };
  if (old && old.st === 'void') return { ok: false, error: 'این صورتحساب باطل شده است.' };
  if (old && !req[CLOSED_DAY_INVOICE_MARK] && set.lockDay && old.day <= set.lockDay) return { ok: false, error: 'دوره‌ی این صورتحساب بسته شده است.' };
  if (old && (role === 'staff' || role === 'consultant') && old.by !== 'خودکار') return { ok: false, error: 'ویرایش صورتحساب ثبت‌شده فقط با حسابدار است.' };
  if (old && req._cdOnly && String(x.at) !== String(old.at || '')) return { ok: false, again: 1, error: 'saved meanwhile' }; /* cashDiscountInvoices reads it again */
  /* x.at: when the invoice the form was opened from was saved; saved again since then by another form → refused, so that change is not erased */
  if (old && req.by !== 'خودکار' && x.at && String(x.at) !== String(old.at || '') && !(x.sendId && old.sid === trimToLength(x.sendId, 60))) return { ok: false, error: 'این صورتحساب بعد از باز شدن فرم عوض شده است؛ فرم را ببندید و دوباره باز کنید. چیزی ثبت نشد.' };
  if (req.by !== 'خودکار' && !plan.startsWith('x:')) { const e = findSecondDeliveryDiscountError(await getRow(db, plan) || {}, c, old); if (e) return { ok: false, error: e }; }
  const party = partyOfPlan(plan), id = old ? old.id : (trimToLength(x.sendId, 60) || uuid());
  /* an automatic rebuild that changes nothing leaves the invoice and its voucher as they are (no void and re-post) */
  if (old && req.by === 'خودکار' && old.by === 'خودکار' && !(Array.isArray(x.pays) && x.pays.length) && old.day === day && old.plan === plan && (old.pname || '') === pname && old.lines === JSON.stringify(c.lines)
    && ['total', 'discC', 'discD', 'parts', 'net', 'fees'].every(k => (Number(old[k]) || 0) === c[k]) && (old.note || '') === trimToLength(x.note, 500) && (old.nid || '') === trimToLength(x.nid, 20) && (old.phone || '') === trimToLength(x.phone, 30) && (old.pfile || '') === trimToLength(x.pfile, 30)
    && (old.doc ? !!(await db.prepare(`SELECT id FROM fin_doc WHERE id=? AND st<>'void'`).bind(old.doc).first()) : !c.net && !c.fees)) {
    const cd = x.cd && typeof x.cd === 'object' ? JSON.stringify(x.cd) : null; if (cd !== (old.cd || null)) await db.prepare('UPDATE fin_inv SET cd=? WHERE id=?').bind(cd, id).run(); /* no room for the cash discount here: the next invoices of the file take the part of this one's work */
    return { ok: true, id, same: true }; }
  if (!old && x.sendId && await db.prepare('SELECT id FROM fin_inv WHERE id=?').bind(id).first()) return { ok: true, id, dup: true };
  const L = listInvoiceVoucherLines(c, party, pname);
  /* xl2 */ const late = !!req[CLOSED_DAY_INVOICE_MARK], r = !late && L.some(l => parseNonNegativeAmount(l.dr) || parseNonNegativeAmount(l.cr)) ? buildVoucherStatements(db, { day, desc: 'صورتحساب ' + pname + (x.note ? ' — ' + x.note : ''), src: 'inv', ref: id, by: req.by, lines: L }, set) : { ops: [], id: '' };
  if (r.error) return { ok: false, error: r.error };
  const ops = old && old.doc ? buildVoucherVoidStatements(db, old.doc, req.by, 'ویرایش صورتحساب') : [];
  ops.push(...r.ops);
  /* audit2 M1 review: a person's form that replaces the automatic invoice keeps what that invoice held (cov) — the lines the person removed or reduced
     are never billed again by a later automatic invoice of the day; an automatic invoice has none */
  const cov = req.by === 'خودکار' || WKON ? null : old && old.cov ? old.cov : old && old.by === 'خودکار' ? JSON.stringify((parseJsonOr(old.lines, []) || []).filter(z => z && z.svc).map(z => ({ svc: z.svc, id: getInvoiceLineIdentity(z), qty: Number(z.qty) || 0 }))) : null;
  /* audit2 money R6 (A): rt (see initInvoiceLinkColumns). A line of an in-place form whose identity was no current work when it was saved is the row the person typed
     again (a corrected tooth number), never the line of a work recorded later with that number; it keeps the mark on later saves while it stays on the
     form, so the meaning of a saved line never changes with the time a later session is saved */
  let rt = null;
  if (cov) { const cid = new Set((parseJsonOr(cov, []) || []).map(z => String(z && z.id || '')).filter(Boolean)), o1 = new Set(old && old.rt ? parseJsonOr(old.rt, []) || [] : []);
    let cur = null; try { const sg = SUG || (plan.startsWith('x:') ? null : await suggestInvoice(db, { id: plan, day })); if (sg && sg.ok) cur = new Set((sg.lines || []).filter(l => l && Number(l.qty) > 0).map(getInvoiceLineIdentity).filter(Boolean)); } catch (e) { cur = null; }
    const R = new Set(); c.lines.forEach(l => { const k = getInvoiceLineIdentity(l); if (k && !cid.has(k) && (o1.has(k) || (cur && !cur.has(k)))) R.add(k); }); rt = JSON.stringify([...R]); }
  /* audit2 money R2: m1a (see initInvoiceLinkColumns) is kept on every save; a person's form that replaces the automatic invoice in place keeps that invoice as recorded
     ({self:1}), so voiding the form restores it. gdT: an automatic save takes pk1's amount; a person's save keeps the recorded one */
  const m1a = req.by !== 'خودکار' && old && old.by === 'خودکار' ? JSON.stringify(Object.assign({ by: [] }, old.m1a ? parseJsonOr(old.m1a, {}) || {} : { lines: parseJsonOr(old.lines, []) || [], discC: Number(old.discC) || 0, discD: Number(old.discD) || 0, parts: Number(old.parts) || 0, note: old.note || '', pfile: old.pfile || '', cd: old.cd || null }, { self: 1 }))
    : old ? old.m1a || null : null;
  const gdT = req.by === 'خودکار' ? (x.gdT !== undefined && x.gdT !== null && x.gdT !== '' ? Number(x.gdT) || 0 : null) : old ? (old.gdT !== undefined && old.gdT !== null && old.gdT !== '' ? Number(old.gdT) : old.by === 'خودکار' && String(old.note || '').includes(GLOBAL_DISCOUNT_LABEL) ? getInvoiceGlobalDiscount(old) : null) : null;
  /* td2 #8: cd — an automatic save takes the td2 part's amount; a person's save keeps the recorded one */
  const cdV = req.by === 'خودکار' ? (x.cd && typeof x.cd === 'object' ? JSON.stringify(x.cd) : null) : old ? old.cd || null : null;
  ops.push(db.prepare(`INSERT OR REPLACE INTO fin_inv (id,no,day,plan,party,pname,nid,phone,pfile,lines,total,discC,discD,parts,net,fees,note,by,at,st,doc,cov,m1a,gdT,rt,fr,wkw,cd,sid) VALUES (?,${old ? '?' : getNextNumberSql('fin_inv')},?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'${late ? 'now' : 'ok'}',?,?,?,?,?,?,?,?,?)`)
    .bind(...[id].concat(old ? [old.no] : []), day, plan, party, pname, trimToLength(x.nid, 20), trimToLength(x.phone, 30), trimToLength(x.pfile, 30), JSON.stringify(c.lines), c.total, c.discC, c.discD, c.parts, c.net, c.fees, trimToLength(x.note, 500), trimToLength(req.by, 60), nowIso(), r.id, cov, m1a, gdT, rt, FR, null, cdV, trimToLength(x.sendId, 60) || null));
  // money taken at the counter goes through the normal payments (same as the consultant's), so cash/cheques are never counted twice
  { const ps = (Array.isArray(x.pays) ? x.pays : []).map(p => p && p.kind === 'card' && p.pos ? String(p.pos) : '').filter(Boolean); if (ps.length) { await initCardReaders(db); for (const q0 of ps) if (!(await db.prepare("SELECT id FROM fin_bank WHERE id=? AND kind='pos'").bind(q0).first())) return { ok: false, error: 'کارتخوان انتخاب‌شده پیدا نشد.' }; } }
  const sk = String(x.sendId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16);
  /* a payment added while editing: its id comes from the form's sendId, so the same form sent again adds nothing */
  const payPre = 'iv-' + id.slice(0, 36) + '-' + (old ? 'e' + (sk.length >= 8 ? sk + '-' : Date.now().toString(36)) : ''), newPays = collectInvoiceFormPayments(x, req.by, i => payPre + i);
  newPays.forEach(q => {
    ops.push(...closedCashOps(db, q.kind === 'cash' ? { [tehranDay()]: q.amount } : {}, 'NOT EXISTS (SELECT 1 FROM pays WHERE id=?)', q.id));
    ops.push(db.prepare('INSERT OR IGNORE INTO pays (id,plan,name,kind,part,amount,due,no,bank,st,at,by,note,upd,pos) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(q.id, plan, pname, q.kind, q.part, q.amount, q.due, q.no, q.bank, q.kind === 'chq' ? 'wait' : 'ok', nowIso(), q.by, 'صورتحساب ' + day, nowIso(), q.pos || '')); });
  { const e = await findResentInvoicePaymentConflict(db, newPays, payPre); if (e) return { ok: false, error: e }; }
  ops.push(bumpQueueVersion(db));
  await db.batch(ops); /* one batch: the voucher, the invoice, its money and the closed day's expected cash together */
  FIN_SYNC_AT = 0; VOUCHER_SYNC_FINGERPRINT = '';
  return { ok: true, id, was: old ? Number(old.total) || 0 : null, total: c.total, wasNet: old ? Number(old.net) || 0 : null, net: c.net }; /* audit2 #4 (+ review: net): the totals before / after go to the change log */
  })(Object.assign({}, req, { inv: Object.assign({}, x, { pays }) })); OUTSIDE_PLAN_TOTALS = null;
  if (out && out.ok && x.plan) { try { await fixCardTransferRows(db, String(x.plan)); } catch (z) { } }
  /* audit2 M1 review: a person's form on a day that already has an automatic invoice: the automatic one is reduced (or voided) at once, so the same work
     is never billed twice (rebuildAutoInvoice keeps the old rule for days before this release) */
  if (out && out.ok && !out.same && !out.dup && req.by !== 'خودکار' && x.plan && !String(x.plan).startsWith('x:') && isDay(x.day)) { try { await rebuildAutoInvoice(db, String(x.plan), x.day, req.by); } catch (z) { console.error('m1 xlAuto', z && z.message); } }
  /* audit2 money W1 R2: the old day of a moved form (a day >= m1from only: an older day is never rebuilt by itself) */
  if (out && out.ok && !out.same && !out.dup && MOVED && MOVED.plan && !String(MOVED.plan).startsWith('x:') && isDay(MOVED.day) && MOVED.day >= await getWorkLinkStartDay(db)) { try { await rebuildAutoInvoice(db, String(MOVED.plan), MOVED.day, req.by, false, MOVED.rec.length ? { rec: MOVED.rec } : null); } catch (z) { console.error('m1 xlAuto moved', z && z.message); } }
  return out;
}
