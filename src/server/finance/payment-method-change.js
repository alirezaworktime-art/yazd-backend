/* reception changes how the surgery part of a confirmed plan is paid: all in cash, or back to the consultant's terms */
/* ---------- owner, 2026-11-18: reception (or the consultant) changes the way of payment of a confirmed plan at «تعیین تکلیف مالی»:
   mode «cash» = the surgery part in cash with the cash discount (5% unless the plan has its own), mode «plan» = back to the consultant's terms.
   Owner, 2026-12-27: the prosthesis part is settled at the impression: its terms (cp, n3) stay the consultant's, and its cheques do not stop «cash»; a file switched
   before that has cp 100 and no n3 — the page reads its prosthesis terms from pay.m50o (prosthesisTerms), so nothing is changed in it.
   The consultant's terms are kept in pay.m50o. The page sends the new total and the two parts (same formulas as the plan form); the
   server accepts only the total that the cash discount explains (helpers in plans/brand-chosen-later.js): «cash» = total - the discount, «plan» = the total that gives
   today's total after the discount — exactly the consultant's amount when it is known (pay.m50o.t: the total before «cash», or the
   amount of the plan reception chose meanwhile, recordChosenPlan; else the one plan left in data.q7t). One cash rule for both
   actions: applyCashDiscount. «cash» is refused when the plan is 100% cash with discount already, and after the surgery day (then runSurgeryCashDiscountOp;
   on a paper file with a new confirmed plan, data.fx4c, only sessions done on the site count, not the paper course's, x.arc). ---------- */
const PAYMENT_TERM_FIELDS = ['cs', 'cp', 'cash', 'n1', 'n3', 'disc', 'opt', 'mode'];
const countSurgeryCheques = async (db, id) => Number(((await db.prepare("SELECT COUNT(*) c FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','ok') AND COALESCE(part,'s')<>'p'").bind(id).first()) || {}).c) || 0;
/* ---------- owner, 2026-12-28: the consultant gave the cash discount in the plan itself and the patient changes their mind at reception: mode «nodisc» = the surgery part without the
   cash discount, with the cash and the number of cheques reception types; sent again it changes only those two; mode «disc» = back to the consultant's terms, until the surgery day.
   The consultant's terms are kept in pay.noDisc {k: terms, c: the cash typed, q: data.q7t}: the prosthesis part stays on them (the page's prosthesisTerms). After the surgery day the
   discount comes off the recorded cost of the surgery too, and the automatic invoices and the ledger follow (cashDiscountInvoices); given back then: «نقد جراحی با تخفیف». ---------- */
/* the terms were agreed again by the consultant: nothing to go back to */
function dropNoDiscountTermsNotInUse(d) { const p = d && d.pay, n = p && p.noDisc; if (n && !(typeof n === 'object' && n.k && String(p.disc) === '0' && String(p.cash) === String(n.c))) delete p.noDisc; }
/* the cash discount inside the recorded cost of the surgery: what gives the recorded amount when it is taken off. sent: as the page works it out, taken when it does so too (a discount
   rounded to the million can have two answers). The server cannot tell the prosthesis share exactly in a file saved without prs, nor under a general discount: there the page's
   amount counts, up to the discount of the whole amount; without one, at most the plan's surgery part */
async function cashDiscountInSurgeryCost(db, d, sg, sent) {
  const a = Number(sg.actual), heal = healingUnitPrices(sg, await getHealingTariff(db, d)).reduce((t, x) => t + x, 0), pct = getCashDiscountPercent(d.pay), noShare = sg.prs == null;
  let net = Math.max(0, a - heal - Math.max(0, Number(sg.prs) || 0)); if (noShare) net = Math.min(net, Math.max(0, (Number((d.parts || {}).S) || 0) - getPlanHealingAmount(d, null, await getHealingTariff(db, null))));
  const of = x => roundCashDiscount(d.pay, (net + x) * pct / 100), s = Math.round(Number(sent)); if (sent != null && s >= 0 && (Math.abs(of(s) - s) <= 1 || ((noShare || generalDiscountLimit(d, Number((d.parts || {}).S) + Number((d.parts || {}).P)) > 0) && s <= Math.max(0, a - heal) * pct / 100 + 1))) return s;
  let x = pct < 100 ? Math.round(net * pct / (100 - pct)) : 0; for (let i = 0; i < 20 && of(x) !== x; i++) x = of(x); return x; }
/* the consultant's own terms, kept by «nodisc», still give the cash discount for the plan as it is now (not when a typed cash amount no longer covers a surgery part that grew) */
const keptDiscountCounts = (d, total) => { const k = (d.pay.noDisc || {}).k, p = d.parts || {}; if (!k) return false; const pay = Object.assign({}, d.pay, { disc: undefined }, k), S = Number(p.S) || 0; return isCashDiscountActive(Object.assign({}, d, { pay, parts: Object.assign({}, p, { S: applyCashDiscount(pay, S, S, getPlanHealingAmount(d, null)) }) }), total); };
async function changeOwnCashDiscount(db, req, role, o, d, mode, hlD) {
  const kept = d.pay.noDisc && d.pay.noDisc.k ? d.pay.noDisc : null, old = Number(o.total) || 0, sg = parseJsonOr(o.surg, null), operated = hasSiteSurgerySession(d, sg);
  if (mode === 'disc' && !kept) return { ok: true, same: 1, total: old };
  if (d.pay.m50o) return { ok: false, error: 'اول «طبق طرح مشاور» را بزنید.' };
  if (mode === 'nodisc' && !kept && !isCashDiscountActive(d, old)) return { ok: false, error: 'طرح این بیمار تخفیف پرداخت نقدی ندارد؛ صفحه را تازه کنید.' };
  if (d.fx4chg) return { ok: false, error: 'طرح این بیمار بعد از تأیید تغییر کرده است؛ اول مشاور آن را دوباره تأیید کند.' };
  if (Array.isArray(d.q7t) && d.q7t.length > 1) return { ok: false, error: 'اول طرح بیمار را انتخاب کنید.' };
  const total = Math.round(Number(req.total)), S0 = Math.round(Number(req.parts && req.parts.S)), P0 = Math.round(Number(req.parts && req.parts.P));
  if (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total || Math.abs(S0 + P0 - (mode === 'disc' ? old : total)) > 1) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60), money = v => formatPersianNumber(v) + ' تومان';
  const ev = await loadTotalHistoryIfNeeded(db, o.id, d), H = getPlanHealingAmount(d, null, hlD), terms = kept ? Object.assign({}, d.pay, { disc: undefined }, kept.k) : d.pay; let title, detail, surg = o.surg, settle = o.settle || '', off = 0;
  if (mode === 'nodisc') {
    const cash = parseWholeNumber(req.cash), n = parseWholeNumber(req.n);
    if (cash > S0) return { ok: false, error: 'مبلغ نقد از هزینه‌ی پارت جراحی بیشتر است.' };
    if (cash < S0 && !(n >= 1 && n <= 36)) return { ok: false, error: 'تعداد چک را بنویسید (۱ تا ۳۶).' };
    if (kept ? total !== old : applyCashDiscount(d.pay, total, S0, H) !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    if (!kept && operated) { if (sg.arc && !d.fx4c || sg.actual == null || !Number.isFinite(Number(sg.actual))) return { ok: false, error: 'هزینه‌ی ثبت‌شده‌ی جراحی این بیمار نامعتبر است؛ با مدیر هماهنگ کنید.' };
      if (req.seen != null && Number(req.seen) !== (sg.sessions || []).length) return { ok: false, error: 'پرونده‌ی جراحی این بیمار هم‌زمان تغییر کرد؛ برگه را ببندید و دوباره باز کنید.' };
      off = await cashDiscountInSurgeryCost(db, d, sg, req.surgOff); }
    const k = {}; PAYMENT_TERM_FIELDS.forEach(f => { if (d.pay[f] !== undefined) k[f] = d.pay[f]; });
    d.pay.noDisc = Object.assign(kept || Object.assign({ k }, d.q7t ? { q: d.q7t } : {}), { c: String(cash) });
    Object.assign(d.pay, { opt: '1', cs: '', cash: String(cash), n1: cash < S0 ? String(n) : '', disc: '0' }); delete d.pay.mode;
    if (!kept && d.q7t) { const q = d.q7t[0]; if (q && q.t && d.brand && q.t[d.brand] != null) d.q7t = [Object.assign({}, q, { t: { [d.brand]: total } })]; else delete d.q7t; }
    if (!kept && operated) { const was = Number(sg.actual), dT = total - old; sg.actual = was + off; sg.planned = (Number(sg.planned) || 0) + dT; sg.nd = { at: now, dT, disc: getCashDiscountPercent(k) }; /* for a session removed later, whose picture still has the discount */
      if (sg.finished) { const open = (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0), d0 = Number(sg.diff) || 0; sg.diff = d0 + off - dT;
        /* a settled difference stays settled: what the patient owes now is the discount, not a new difference */ if (!open && settle !== 'pending') sg.settledDiff = (Number(sg.settledDiff) || 0) + off - dT; }
      surg = JSON.stringify(sg); }
    title = kept ? 'نقد و چک پارت جراحی تغییر کرد' : 'تخفیف نقدی پارت جراحی برداشته شد'; detail = 'نقد ' + money(cash) + (cash < S0 ? '، ' + formatPersianNumber(n) + ' چک' : '، بدون چک') + (kept ? '' : ' · جمع طرح از ' + old + ' به ' + total);
  } else {
    if (operated) return { ok: false, error: 'بعد از روز جراحی «نقد جراحی با تخفیف» را بزنید.' };
    if (await countSurgeryCheques(db, o.id)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید.' };
    if (total !== applyCashDiscount(terms, old, S0, H)) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    PAYMENT_TERM_FIELDS.forEach(f => { if (kept.k[f] !== undefined) d.pay[f] = kept.k[f]; else delete d.pay[f]; }); if (kept.q) d.q7t = kept.q; delete d.pay.noDisc;
    if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR };
    title = 'تخفیف نقدی پارت جراحی برگشت'; detail = 'جمع طرح از ' + old + ' به ' + total; }
  recordNewPlanTotal(d, old, total, now, ev); d.parts = { S: total - P0, P: P0 }; d.pay.m50By = who; d.pay.m50At = now;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, surg=?, settle=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, surg, settle, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm50PayMode', 'fin', title, trimToLength(detail, 300)), bumpQueueVersion(db)]);
  const warn = mode === 'nodisc' && !kept && operated ? await cashDiscountInvoices(db, o.id, who, role) : '';
  return Object.assign({ ok: true, mode, total, was: old }, warn ? { warn } : {});
}
async function changePaymentTerms(db, req, role) {
  const hlD = await getHealingTariff(db, null); /* td4: the settings healing tariff when the plan has none */
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}; if (!d.pay || typeof d.pay !== 'object') d.pay = {};
  if (d.pay.blater && d.brand === 'ref') return { ok: false, error: 'اول برند ایمپلنت بیمار را ثبت کنید.' };
  const mode = String(req.mode || ''); if (mode === 'nodisc' || mode === 'disc') return changeOwnCashDiscount(db, req, role, o, d, mode, hlD);
  if (d.pay.noDisc && mode === 'cash' && !keptDiscountCounts(d, Number(o.total) || 0)) delete d.pay.noDisc;
  if (d.pay.noDisc && mode === 'cash') return { ok: false, error: 'اول تخفیف نقدی طرح مشاور را برگردانید؛ صفحه را تازه کنید.' };
  if (mode !== 'cash' && mode !== 'plan') return { ok: false, error: 'روش پرداخت را انتخاب کنید.' };
  const on = !!(d.pay.m50o && typeof d.pay.m50o === 'object');
  if (mode === 'cash' && on) return { ok: true, same: 1, total: Number(o.total) || 0 };
  if (mode === 'plan' && !on) return { ok: true, same: 1, total: Number(o.total) || 0 };
  const N = v => Math.round(Number(v)), total = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
  if (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total) return { ok: false, error: 'مبلغ طرح درست نیست.' };
  const old = Number(o.total) || 0, ev = await loadTotalHistoryIfNeeded(db, o.id, d); let cl15P = null; /* cl15 #9: the prosthesis part, untouched by the cash discount */
  if (mode === 'cash') {
    if (total > old) return { ok: false, error: 'مبلغ نقدی نباید از جمع طرح بیشتر باشد؛ صفحه را تازه کنید.' };
    if (isCashDiscountActive(d, old)) return { ok: false, error: 'طرح مشاور خودش ۱۰۰٪ نقد با تخفیف است.' };
    { if (hasSiteSurgerySession(d, parseJsonOr(o.surg, null))) return /* a new plan confirmed on a paper file (fx4c): the paper course's sessions (x.arc) are not its surgery */ { ok: false, error: 'بعد از روز جراحی تخفیف نقدی فقط روی پارت جراحی است؛ «نقد جراحی با تخفیف» را بزنید.' }; }
    if (await countSurgeryCheques(db, o.id)) return { ok: false, error: 'برای پارت جراحی این بیمار چک ثبت شده است؛ اول چک‌های جراحی را در «پرداخت‌ها» حذف کنید، بعد «نقدی کامل» را بزنید.' };
    const keep = {}; PAYMENT_TERM_FIELDS.forEach(k => { if (d.pay[k] !== undefined) keep[k] = d.pay[k]; }); keep.t = old; d.pay.m50o = keep; /* t: the consultant's amount, for «طبق طرح مشاور» */
    d.pay.cs = '100'; d.pay.cash = ''; d.pay.n1 = '';
    if (!isExactPlan(d.pay)) d.pay.discExact = 1; /* a discount given now is to the toman, in an earlier plan too (there is no surgery session yet) */
    if (!(Number(toEnglishDigits(String(d.pay.disc == null ? '' : d.pay.disc)).replace(/[^\d.]/g, '')) > 0)) d.pay.disc = '5';
    if (String(d.pay.opt) === '3') d.pay.opt = '2';
    const Sx = getSurgeryPartAmount(d, old, null) < old || !(S0 + P0 === old) ? getSurgeryPartAmount(d, old, null) : S0; /* cl15 #9: the stored split of the plan first; the page split only without one, and only when it adds up */
    if (Sx > old || total !== applyCashDiscount(d.pay, old, Sx, getPlanHealingAmount(d, null, hlD))) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR }; /* fa1 J: the discount of the page, nothing else; cl15 #9: of the surgery part S0 only */
    cl15P = old - Sx;
    if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR };
  } else { /* fa1 J: back = the consultant's amount when it is known, else the total that the discount was taken from */
    const ca = [parseWholeNumber(d.pay.m50o.t), Array.isArray(d.q7t) && d.q7t.length === 1 && d.brand ? getStoredPlanAmount(d, 0, d.brand) : 0].find(x => x > 0 && (x === old || applyCashDiscount(d.pay, x, getSurgeryPartAmount(d, x, req.parts), getPlanHealingAmount(d, null, hlD)) === old));
    if (ca ? total !== ca : applyCashDiscount(d.pay, total, getSurgeryPartAmount(d, total, req.parts), getPlanHealingAmount(d, null, hlD)) !== old) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
    const k0 = d.pay.m50o; PAYMENT_TERM_FIELDS.forEach(k => { if (k0[k] !== undefined) d.pay[k] = k0[k]; else delete d.pay[k]; }); delete d.pay.m50o; }
  const now = nowIso(), who = trimToLength((req._user && req._user.name) || req.by || ({ staff: 'منشی', consultant: 'مشاور' })[role], 60);
  recordNewPlanTotal(d, old, total, now, ev);
  if (cl15P != null) d.parts = { S: total - cl15P, P: cl15P };
  else d.parts = splitTotalByPart(d, S0, P0, total, null, hlD) || d.parts;
  d.pay.m50By = who; d.pay.m50At = now;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm50PayMode', 'fin', mode === 'cash' ? 'روش پرداخت پارت جراحی: نقدی کامل با تخفیف' : 'روش پرداخت پارت جراحی: برگشت به شرایط طرح', trimToLength('جمع طرح از ' + old + ' به ' + total, 300)), bumpQueueVersion(db)]);
  return { ok: true, mode, total, was: old };
}
