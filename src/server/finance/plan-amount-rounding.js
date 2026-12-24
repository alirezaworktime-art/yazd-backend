/* exact or rounded amounts of a plan: the mark in its terms, one rounding for the whole server, and the check of what an older page sends */
/* owner, 2026-12-24: amounts are exact, to the toman. A plan agreed before keeps the amounts it was agreed with, so every later step of that file
   (sessions, corrections, settlement, invoice, brand chosen later, discount after surgery) keeps the rounding it had: the cash discount to the million,
   the cash of option 3 to 100,000 (unit). Which rule a file follows is the mark stored in its own terms (pay.exact), never a date; the page prices with the same mark
   (roundPlanAmount). Monthly cheques stay multiples of 100,000: that is the page's split, not a rounding of the plan. */
const isExactPlan = pay => !!pay && Number(pay.exact) === 1;
const roundPlanAmount = (pay, v, unit = 1e6) => isExactPlan(pay) || (unit === 1e6 && v < 1e6) ? Math.round(v) : Math.round(v / unit) * unit;
/* a plan the patient agreed to here. A paper file is stored as confirmed too, but until a plan is confirmed for it here (fx4c, with the accepted amount ctot) it has
   none, or only a draft */
const isPlanAgreed = (status, d) => ['confirmed', 'modified'].includes(status || '') && !(d && d.arc && d.h && d.h.arc && !d.fx4c && d.ctot == null);
/* the page looks for this exact text (plan/stale-plan-draft.js) */
const ROUNDED_AMOUNTS_ERROR = 'این صفحه قدیمی است و مبلغ‌های این طرح را گرد می‌کند؛ صفحه را تازه کنید و طرح را دوباره باز و ثبت کنید.';
/* save / confirm / toConsult / undecided: the mark is set only while the plan was never agreed, by a page that counts to the toman (record.exact); an older
   page's plan goes without it and stays on the earlier rule here and on the page. On an agreed plan the stored mark stays: a total counted by the other rule is
   refused and nothing is recorded. The doctor's page does not see the terms: its save keeps the stored terms and total. Returns an error to send back, or null */
async function exactAmountsGuard(db, req, role) { const rec = req && req.record; if (!rec || !rec.data || typeof rec.data !== 'object') return null;
  const o = rec.id ? await getRow(db, String(rec.id)) : null, d = o ? parseJsonOr(o.data, {}) || {} : {}, pay = rec.data.pay && typeof rec.data.pay === 'object' ? rec.data.pay : null, sent = isExactPlan(pay), knows = !!rec.exact;
  if (!o || !isPlanAgreed(o.status, d)) { if (pay && !(sent && knows)) delete pay.exact; return null; }
  const kept = isExactPlan(d.pay);
  if (role !== 'doctor') { if (kept && !knows) return { ok: false, error: ROUNDED_AMOUNTS_ERROR }; if (knows && kept !== sent) return { ok: false, stale: 1, error: STALE_PLAN_ERROR }; }
  if (kept && !sent) rec.data.pay = Object.assign({}, pay, { exact: 1 }); else if (!kept && pay) delete pay.exact;
  return null; }
/* the surgery cost sent by a page that rounds the cash discount (no exact), for a file counted to the toman */
const sentRounded = (d, total, req) => isExactPlan(d && d.pay) && !req.exact && isCashDiscountActive(d, total);
