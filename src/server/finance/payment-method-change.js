/* reception changes how a confirmed plan is paid: all in cash, or back to the consultant's terms */
/* ---------- owner, 2026-11-18: reception (or the consultant) changes the way of payment of a confirmed plan at «تعیین تکلیف مالی»:
   mode «cash» = everything in cash with the cash discount (5% unless the plan has its own), mode «plan» = back to the consultant's terms.
   The consultant's terms are kept in pay.m50o. The page sends the new total and the two parts (same formulas as the plan form); the
   server accepts only the total that the cash discount explains (helpers in plans/brand-chosen-later.js): «cash» = total - the discount, «plan» = the total that gives
   today's total after the discount — exactly the consultant's amount when it is known (pay.m50o.t: the total before «cash», or the
   amount of the plan reception chose meanwhile, recordChosenPlan; else the one plan left in data.q7t). One cash rule for both
   actions: applyCashDiscount. «cash» is refused when the plan is 100% cash with discount already, and after the surgery day (then runSurgeryCashDiscountOp;
   on a paper file with a new confirmed plan, data.fx4c, only sessions done on the site count, not the paper course's, x.arc). ---------- */
const PAYMENT_TERM_FIELDS = ['cs', 'cp', 'cash', 'n1', 'n3', 'disc', 'opt', 'mode'];
/* the consultant's terms kept under reception's «نقدی کامل» (pay.m50o) belong to that state only. The plan form sends them back with the plan; when the
   consultant agrees the plan again with other terms (not all in cash), the plan is on those terms and nothing is kept to go back to: a kept copy would
   make every later step read the plan as «نقدی کامل» (the chips of «تعیین تکلیف مالی», the plan or brand chosen later, the 5% after surgery) */
function dropFullCashTermsNotInUse(d) { const p = d && d.pay; if (!p || typeof p !== 'object' || !p.m50o) return;
  if (!(String(p.mode) === 'cash' || (parseWholeNumber(p.cs) >= 100 && parseWholeNumber(p.cp) >= 100))) delete p.m50o; }
async function changePaymentTerms(db, req, role) {
  const hlD = await getHealingTariff(db, null); /* td4: the settings healing tariff when the plan has none */
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}; if (!d.pay || typeof d.pay !== 'object') d.pay = {};
  if (d.pay.blater && d.brand === 'ref') return { ok: false, error: 'اول برند ایمپلنت بیمار را ثبت کنید.' };
  const mode = String(req.mode || ''); if (mode !== 'cash' && mode !== 'plan') return { ok: false, error: 'روش پرداخت را انتخاب کنید.' };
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
    const cq = await db.prepare("SELECT COUNT(*) c FROM pays WHERE plan=? AND kind='chq' AND st IN ('wait','ok')").bind(o.id).first();
    if (cq && Number(cq.c) > 0) return { ok: false, error: 'برای این بیمار چک ثبت شده است؛ اول چک‌ها را در «پرداخت‌ها» حذف کنید، بعد «نقدی کامل» را بزنید.' };
    const keep = {}; PAYMENT_TERM_FIELDS.forEach(k => { if (d.pay[k] !== undefined) keep[k] = d.pay[k]; }); keep.t = old; d.pay.m50o = keep; /* t: the consultant's amount, for «طبق طرح مشاور» */
    d.pay.cs = '100'; d.pay.cp = '100'; d.pay.cash = ''; d.pay.n1 = ''; d.pay.n3 = ''; d.pay.mode = 'cash';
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
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id), ...keepCountedPlanOps(db, o),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, who, role, 'm50PayMode', 'fin', mode === 'cash' ? 'روش پرداخت: نقدی کامل با تخفیف' : 'روش پرداخت: برگشت به شرایط طرح', trimToLength('جمع طرح از ' + old + ' به ' + total, 300)), bumpQueueVersion(db)]);
  return { ok: true, mode, total, was: old };
}
