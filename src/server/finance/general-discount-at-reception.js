/* reception gives a general discount on the surgery part: of the clinic's share, of the doctors' shares, or of both in proportion */
/* ---------- owner, 2026-12-29: «تعیین تکلیف مالی» has «تخفیف کلینیک / تخفیف پزشک / تخفیف کل», before and after the surgery. It is the consultant's general discount of the plan
   (pay.gdv / gdw / gdwhy, amount pay.gdAmt), always a toman amount and of the surgery part only (pay.gds = 1): the plan total, the surgery part, the PDF, a later correction of a session and
   the automatic invoices read it there. A percent typed by reception is only shown (gdpct). «کل» lowers every doctor's share and the clinic's by the same percent (saveInvoice).
   genDisc {id, amt, w: c|d|t, why, pct, gross, total, parts, seen, surgD}: amt 0 takes it off. The page sends the amounts it works out: gross = the surgery part with the new discount before
   the cash discount, surgD = what the recorded cost of the surgery done moves; the server takes them only when the two discounts explain them.
   After a surgery session the recorded cost, the automatic invoices and the ledger follow; a day of the closed period gets its difference with the date of today. ---------- */
const GENERAL_DISCOUNT_SHARES = { c: 'تخفیف کلینیک', d: 'تخفیف پزشک', t: 'تخفیف کل' };
/* a typed cash amount is «100% cash» only against a surgery part: a changed part must neither give nor lose the cash discount */
function keepCashDiscountState(d, was, total) { const now = isCashDiscountActive(d, total); if (now === was) return; if (was) Object.assign(d.pay, { cs: '100', cash: '' }); else d.pay.disc = '0'; }
/* what the general discount moves of the recorded cost (x), of the plan total (dT) and of both before the cash discount (g); kept with its sum, for a session edited or removed later whose picture has the amounts before */
function moveSurgeryCost(sg, x, dT, g, now, settle) { const open = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0); sg.actual = Number(sg.actual) + x; sg.planned = (Number(sg.planned) || 0) + dT;
  sg.gdMoved = { at: now, a: (Number((sg.gdMoved || {}).a) || 0) + x, t: (Number((sg.gdMoved || {}).t) || 0) + dT, g: (Number((sg.gdMoved || {}).g) || 0) + g };
  if (sg.finished) { sg.diff = (Number(sg.diff) || 0) + x - dT; if (!open && settle !== 'pending') sg.settledDiff = (Number(sg.settledDiff) || 0) + x - dT; } }
/* the days with an automatic invoice of the file, in order; a closed day with its books as they are before the change */
async function readInvoiceDaysBeforeDiscount(db, id) { await initFinance(db); await initInvoiceLinkColumns(db); const L = [];
  for (const { day } of (await db.prepare("SELECT DISTINCT CASE WHEN cr IS NULL THEN day ELSE json_extract(cr,'$.day') END day FROM fin_inv WHERE plan=? AND by='خودکار' AND st='ok' ORDER BY 1").bind(id).all()).results) if (isDay(day)) L.push({ day, B: await readBooksBeforeCorrection(db, id, day) });
  return L; }
/* the invoices take the new discount, day by day → the text for the person */
async function putGeneralDiscountInBooks(db, id, days, by, role) { const T = [];
  for (const { day, B } of days) try {
    if (!B) { T.push(await rebuildOpenDayForDiscount(db, id, day, by, role)); continue; }
    const now = B.was && (B.disc = 1) && await countClosedDayInvoice(db, id, day), P = now && await postCorrectionDifference(db, id, B, now, 0, by, role); T.push(P ? P.warn : 'صورتحساب روز ' + formatJalaliDateOrText(day) + ' (دوره‌ی بسته) با این تخفیف یکی نشد؛ به حسابدار خبر بدهید.');
  } catch (e) { console.error('general discount invoice', day, e && e.message); T.push('صورتحساب روز ' + formatJalaliDateOrText(day) + ' با این تخفیف یکی نشد؛ به حسابدار خبر بدهید.'); }
  return T.filter(Boolean).join(' '); }
/* what the invoices hold differs from the discount of the file: a person's invoice is never changed; and a doctors' discount above the shares, the rest of which the clinic carries → the text */
async function tellGeneralDiscountGap(db, id, w, by, role) { try {
  const CK = await clinicIncomeKeys(db, id), V = (await db.prepare("SELECT day, by, note, lines, discC, discD, gdT, cd, cr FROM fin_inv WHERE plan=? AND st='ok'").bind(id).all()).results, o = await getRow(db, id), g = readGlobalDiscount(parseJsonOr(o.data, {}) || {}), T = [], money = v => formatPersianNumber(Math.abs(v)) + ' تومان ';
  const held = V.reduce((a, v) => a + (getInvoiceGlobalDiscount(v) || 0), 0), work = V.reduce((a, v) => a + surgeryDiscountLines(parseJsonOr(v.lines, []) || [], CK), 0), gap = Math.min(g ? g.amt : 0, Math.max(0, work)) - held;
  if (gap && V.some(v => v.by !== 'خودکار' && !v.cr)) { T.push(money(gap) + 'تخفیف پارت جراحی ' + (gap > 0 ? 'در صورتحساب و دفتر نیامد' : 'در صورتحساب و دفتر ماند') + ' (صورتحساب دستی)؛ به حسابدار خبر بدهید.'); await db.batch([prepareFinanceEventInsert(db, id, 'genDisc', 'تخفیف پارت جراحی با صورتحساب یکی نیست', T[0], by, role), bumpQueueVersion(db)]); }
  if (w === 'd' && !gap) { const doc = V.reduce((a, v) => a + (Number(v.discD) || 0), 0); if (held > doc) T.push('سهم پزشکان این جراحی ' + money(doc) + 'بود؛ ' + money(held - doc) + 'باقی تخفیف از سهم کلینیک کم شد.'); }
  return T.join(' '); } catch (e) { console.error('general discount gap', e && e.message); return ''; } }
async function changeGeneralDiscount(db, req, role) {
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, null); if (!d.pay || typeof d.pay !== 'object') d.pay = {};
  if (d.pay.blater && d.brand === 'ref') return { ok: false, error: 'اول برند ایمپلنت بیمار را ثبت کنید.' };
  if (d.fx4chg) return { ok: false, error: 'طرح این بیمار بعد از تأیید تغییر کرده است؛ اول مشاور آن را دوباره تأیید کند.' };
  if ((Array.isArray(d.q7t) && d.q7t.length > 1) || (d.pay.plater && d.alt && d.alt.mode !== 'none')) return { ok: false, error: 'اول طرح بیمار را انتخاب کنید.' };
  if (d.arc && !d.fx4c) return { ok: false, error: 'هزینه‌ی این پرونده‌ی کاغذی در خود پرونده نوشته شده است؛ تخفیف را همان‌جا ثبت کنید.' };
  const amt = Math.round(Number(req.amt)), was = readGlobalDiscount(d), a0 = was ? was.amt : 0, w = String(req.w || ''), why = trimToLength(String(req.why || '').trim(), 200);
  if (!(amt >= 0) || amt > 1e13) return { ok: false, error: 'مبلغ تخفیف درست نیست.' };
  if (!amt && !a0) return { ok: true, same: 1, total: Number(o.total) || 0 };
  if (amt && !GENERAL_DISCOUNT_SHARES[w]) return { ok: false, error: 'مشخص کنید تخفیف از سهم کلینیک، پزشک یا هر دو کم شود.' };
  if (amt && !why) return { ok: false, error: 'دلیل تخفیف را بنویسید.' };
  if (was && was.s && amt === a0 && w === was.w && why === was.why) return { ok: true, same: 1, total: Number(o.total) || 0 };
  if (was && !was.s && parseDiscountOrGuideAmount(d.pay.gdP) > 0) return { ok: false, error: 'مشاور روی کل این طرح (جراحی و پروتز) تخفیف داده است؛ این تخفیف در فرم مشاور عوض می‌شود.' };
  const old = Number(o.total) || 0, total = Math.round(Number(req.total)), G = Math.round(Number(req.gross)), P0 = Math.round(Number(req.parts && req.parts.P)), H = getPlanHealingAmount(d, null, await getHealingTariff(db, null));
  if (![total, G, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13)) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
  if (!total || G <= H) return { ok: false, error: 'تخفیف باید از هزینه‌ی پارت جراحی کمتر باشد.' };
  const cash = isCashDiscountActive(d, old), of = (g, on) => on ? applyCashDiscount(d.pay, g + P0, g, H) : g + P0;
  if (of(G, cash) !== total || of(G + amt - a0, cash) !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
  const dT = total - old, pct = getCashDiscountPercent(d.pay), now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60), ev = await loadTotalHistoryIfNeeded(db, o.id, d);
  const operated = hasSiteSurgerySession(d, sg), money = v => formatPersianNumber(v) + ' تومان'; let settle = o.settle || '';
  if (operated) { if (Number(req.seen) !== (sg.sessions || []).length) return { ok: false, error: SURGERY_CHANGED_MEANWHILE_ERROR }; if (!hasUsableSurgeryCost(d, sg)) return { ok: false, error: SURGERY_COST_UNUSABLE_ERROR };
    /* the cost of the work done never goes below 0: a first small session costs less than the discount, so less than the whole change shows in it (the page: surgActual) */
    const x = Math.round(Number(req.surgD)), want = (a0 - amt) * (cash ? 1 - pct / 100 : 1), less = x * want >= 0 && Math.abs(x) < Math.abs(want) && (want > 0 || !sg.finished) && (want > 0 ? Number(sg.actual) : Number(sg.actual) + x) < Math.max(a0, amt) + Math.max(0, Number(sg.prs) || 0);
    if (!Number.isFinite(x) || (!less && Math.abs(x - want) > (cash && !isExactCashDiscount(d.pay) ? 1e6 : 2)) || Number(sg.actual) + x < (less ? 0 : Math.max(0, Number(sg.prs) || 0))) return { ok: false, error: 'تخفیف از هزینه‌ی کار انجام‌شده‌ی جراحی بیشتر است یا پرونده هم‌زمان تغییر کرده؛ صفحه را تازه کنید.' };
    moveSurgeryCost(sg, x, dT, a0 - amt, now, settle); }
  Object.assign(d.pay, { gdm: 'a', gdv: amt ? String(amt) : '', gdw: amt ? w : '', gdwhy: amt ? why : '', gdAmt: amt ? String(amt) : '', gdS: amt ? String(amt) : '', gdP: '', gds: 1, gdBy: who, gdAt: now });
  const shown = Number(req.pct); if (amt && shown > 0 && shown <= 100) d.pay.gdpct = shown; else delete d.pay.gdpct;
  /* the amounts kept for «طبق طرح مشاور» are of the plan with this discount too */
  if (d.pay.m50o && parseWholeNumber(d.pay.m50o.t) > 0) d.pay.m50o.t = parseWholeNumber(d.pay.m50o.t) + a0 - amt;
  if (d.pay.noDisc && Array.isArray(d.pay.noDisc.q) && d.pay.noDisc.q[0]) { const q = d.pay.noDisc.q[0], k = Object.assign({}, d.pay, { disc: undefined }, d.pay.noDisc.k), on = d.brand && isCashDiscountActive(Object.assign({}, d, { pay: k, parts: { S: G, P: P0 } }), total);
    if (d.brand) d.pay.noDisc.q = [Object.assign({}, q, { t: { [d.brand]: on ? applyCashDiscount(k, G + P0, G, H) : G + P0 } })]; else delete d.pay.noDisc.q; }
  if (d.q7t) { const q = d.q7t[0]; if (q && q.t && d.brand && q.t[d.brand] != null) d.q7t = [Object.assign({}, q, { t: { [d.brand]: total } })]; else delete d.q7t; }
  d.parts = { S: total - P0, P: P0 }; recountInstalmentCash(d, total - P0); keepCashDiscountState(d, cash, total);
  if (amt > a0 && sg && (listForgiven(sg).length || (Number(sg.waived) || 0) > (Number((sg.m52d || {}).amt) || 0)) && await wouldIncreaseCredit(db, Object.assign({}, o, { surg: JSON.stringify(sg) }), total, d, ev)) return { ok: false, error: 'از بدهی این بیمار مبلغی بخشیده شده است؛ با این تخفیف بستانکار می‌شود. مبلغ کمتری بنویسید.' };
  recordNewPlanTotal(d, old, total, now, ev);
  const days = operated ? await readInvoiceDaysBeforeDiscount(db, o.id) : [];
  if (operated && sg.m52d) { const row = Object.assign({}, o, { total, data: JSON.stringify(d) });
    /* given before the end of the surgery: it is the percent of the plan until then, so of the plan with this discount */
    if (surgeryDiscountTop(sg.m52d, siteSurgeryEnd(sg, sg.finishedAt || '')) > 0) { const top = roundCashDiscount(d.pay, (await surgeryDiscountBase(db, row, d, sg)).plan * (Number(sg.m52d.pct) > 0 ? Number(sg.m52d.pct) : 5) / 100); if (surgeryGoesOn(sg)) setSurgeryDiscount(sg, top, { top }); else sg.m52d.top = top; }
    const x = await refitSurgeryDiscount(db, row, sg, sg.finishedAt || ''); if (x) x.done = 1; }
  const label = amt ? GENERAL_DISCOUNT_SHARES[w] + (d.pay.gdpct ? ' ' + formatPersianNumber(d.pay.gdpct) + '٪' : '') : 'تخفیف پارت جراحی برداشته شد';
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, surg=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, operated ? JSON.stringify(sg) : o.surg, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'genDisc', 'fin', amt ? label + ' روی پارت جراحی' : label,
      trimToLength((amt ? money(amt) + (a0 ? ' (قبلاً ' + money(a0) + ')' : '') : 'قبلاً ' + money(a0)) + ' · جمع طرح از ' + old + ' به ' + total + (amt ? ' · دلیل: ' + why : ''), 300)), bumpQueueVersion(db)]);
  let warn = ''; if (operated) { OUTSIDE_PLAN_TOTALS = null; warn = await putGeneralDiscountInBooks(db, o.id, days, who, role); if (sg.m52d) warn = [warn, await cashDiscountInvoices(db, o.id, who, role)].filter(Boolean).join(' '); }
  if (operated) warn = [warn, await tellGeneralDiscountGap(db, o.id, amt && w, who, role)].filter(Boolean).join(' ');
  return Object.assign({ ok: true, amt, total, was: old }, warn ? { warn } : {});
}
