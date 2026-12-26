/* exact or rounded amounts of a plan: the mark in its terms, one rounding for the whole server, and the check of what an older page sends */
/* owner, 2026-12-24: amounts are exact, to the toman. A plan agreed before keeps the amounts it was agreed with, so every later step of that file
   (sessions, corrections, settlement, invoice, brand chosen later, discount after surgery) keeps the rounding it had: the cash discount to the million,
   the cash of option 3 to 100,000 (unit). Which rule a file follows is the mark stored in its own terms (pay.exact), never a date; the page prices with the same mark
   (roundPlanAmount). Monthly cheques stay multiples of 100,000: that is the page's split, not a rounding of the plan. */
const isExactPlan = pay => !!pay && Number(pay.exact) === 1;
const roundPlanAmount = (pay, v, unit = 1e6) => isExactPlan(pay) || (unit === 1e6 && v < 1e6) ? Math.round(v) : Math.round(v / unit) * unit;
/* owner, 2026-12-25: the cash discount of a plan agreed before is exact too, unless a surgery session is already recorded with the rounded one. The mark is
   pay.discExact (set by finance/exact-cash-discount-of-earlier-plans.js, and by whatever gives a new discount); its other amounts keep their rounding */
const isExactCashDiscount = pay => isExactPlan(pay) || (!!pay && Number(pay.discExact) === 1);
const roundCashDiscount = (pay, v) => isExactCashDiscount(pay) ? Math.round(v) : roundPlanAmount(pay, v);
/* a surgery session done on this site; the paper course's sessions (x.arc) of a paper file with a plan confirmed here (fx4c) are not its surgery */
const hasSiteSurgerySession = (d, sg) => ((sg && sg.sessions) || []).some(x => x && !(d && d.fx4c && x.arc));
/* an agreed plan that rounds until now: is its cash discount exact from the next save on? No surgery session yet, or no discount to keep as it was recorded */
function cashDiscountTurnsExact(status, d, sg, total) { if (!isPlanAgreed(status, d) || isExactCashDiscount(d.pay)) return false;
  return !hasSiteSurgerySession(d, sg) || !((sg && sg.m52d) || isCashDiscountActive(d, total)); }
/* how the page counted (exact in its requests): 1 = plans to the toman, 2 = also the exact cash discount of an earlier plan. An amount of a surgery session comes with 1
   when the file still had the rounded discount as the page read it, so it is not taken once the file is exact */
const pageCountsExact = (pay, req) => (Number(req && req.exact) || 0) >= (isExactPlan(pay) ? 1 : isExactCashDiscount(pay) ? 2 : 0);
/* a plan the patient agreed to here. A paper file is stored as confirmed too, but until a plan is confirmed for it here (fx4c, with the accepted amount ctot) it has
   none, or only a draft */
const isPlanAgreed = (status, d) => ['confirmed', 'modified'].includes(status || '') && !(d && d.arc && d.h && d.h.arc && !d.fx4c && d.ctot == null);
/* the page looks for this exact text (plan/stale-plan-draft.js) */
const ROUNDED_AMOUNTS_ERROR = 'این صفحه قدیمی است و مبلغ‌های این طرح را گرد می‌کند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
/* save / confirm / toConsult / undecided: the mark is set only while the plan was never agreed, by a page that counts to the toman (record.exact); an older
   page's plan goes without it and stays on the earlier rule here and on the page. On an agreed plan the stored mark stays: a total counted by the other rule is
   refused and nothing is recorded; the same for the mark of the cash discount (pay.discExact), which a plan without it takes when it is due (cashDiscountTurnsExact).
   The doctor's page does not see the terms: its save keeps the stored terms and total. The signature of an agreed plan for a referral (signOnly) sends the stored terms
   and amounts back as they are: nothing to check, a discount that is still rounded stays so until the plan is confirmed again. Returns an error to send back, or null */
async function exactAmountsGuard(db, req, role) { const rec = req && req.record; if (!rec || !rec.data || typeof rec.data !== 'object') return null;
  const o = rec.id ? await getRow(db, String(rec.id)) : null, d = o ? parseJsonOr(o.data, {}) || {} : {}, pay = rec.data.pay && typeof rec.data.pay === 'object' ? rec.data.pay : null, sent = isExactPlan(pay), knows = !!rec.exact;
  if (!o || !isPlanAgreed(o.status, d)) { if (pay) { if (!(sent && knows)) delete pay.exact; delete pay.discExact; } return null; }
  if (req._referral && req._referral.signOnly) return null;
  const kept = isExactPlan(d.pay), due = !kept && (isExactCashDiscount(d.pay) || cashDiscountTurnsExact(o.status, d, parseJsonOr(o.surg, null), Number(o.total) || 0));
  if (role !== 'doctor') { if (kept && !knows) return { ok: false, error: ROUNDED_AMOUNTS_ERROR }; if (knows && kept !== sent) return { ok: false, stale: 1, error: STALE_PLAN_ERROR };
    /* with a discount in the terms the page has to count it by the mark of the file; a typed cash amount may be one */
    const marked = !!pay && Number(pay.discExact) === 1, may = !!pay && getCashDiscountPercent(pay) > 0 && (!isBlankValue(pay.cash) || parseWholeNumber(pay.cs) >= 100);
    if (due && !marked && may) return Number(rec.exact) >= 2 ? { ok: false, stale: 1, error: STALE_PLAN_ERROR } : { ok: false, error: ROUNDED_AMOUNTS_ERROR };
    if (!due && !kept && marked) return { ok: false, stale: 1, error: STALE_PLAN_ERROR }; }
  if (kept && !sent) rec.data.pay = Object.assign({}, pay, { exact: 1 }); else if (!kept && pay) delete pay.exact;
  if (rec.data.pay) { if (role === 'doctor' ? !kept && isExactCashDiscount(d.pay) : due) rec.data.pay.discExact = 1; else delete rec.data.pay.discExact; }
  return null; }
/* the surgery cost sent by a page that rounds the cash discount (pageCountsExact), for a file whose discount is to the toman */
const sentRounded = (d, total, req) => !pageCountsExact(d && d.pay, req) && isCashDiscountActive(d, total);
