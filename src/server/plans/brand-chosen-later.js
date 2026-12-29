/* a brand chosen later by the patient, option 3, and the totals a confirmed plan may change to */
/* ---- owner, 2026-11-05: brand chosen later by the patient (reception sets it, terms of the consultant, amounts of that brand);
   «۷۰٪ نقد، بقیه روز قالب‌گیری» (opt 3, getStepPaymentShortfall); referral to the surgeon locked until the surgery part is
   settled — only the consultant or the manager can allow it with a reason. ---- */
/* the five groups every plan has amounts for. A plan whose brand is left for later is priced with the cheapest of these; a group added in the settings (isAddedGroupKey) is one more to choose from */
const IMPLANT_BRAND_CODES = ['ir', 'ko', 'it', 'sw', 'rt'];
const isPartialCashOption = d => d && d.pay && String(d.pay.opt) === '3';
/* owner, 2026-12-28: reception's «۷۰٪ نقد، بقیه روز قالب‌گیری» (changeOwnCashDiscount, mode «part»): option 3 with 70%, no cash discount, the consultant's terms kept in pay.noDisc (m: 'part').
   Its rest is paid on the impression day, not at the uncovering: a plan without a prosthesis part has no impression here and keeps the rule of option 3 */
const isSeventyCashChoice = pay => { const n = pay && pay.noDisc; return !!(n && typeof n === 'object' && n.k && n.m === 'part' && String(pay.opt) === '3' && String(pay.c3) === '70' && String(pay.disc) === '0' && isBlankValue(pay.cash)); };
const restWaitsForImpression = d => isSeventyCashChoice(d && d.pay) && Number((d.parts || {}).P) > 0;
const getRequiredCashPercent = d => { const v = Number(toEnglishDigits(String((d && d.pay && d.pay.c3) || '')).replace(/[^\d.]/g, '')); return v > 0 && v <= 100 ? v : 70; };
/* the surgery part was agreed in cash with its discount after the surgery (cash-discount-after-surgery.js): the whole part is owed, whatever cash the plan had agreed */
const isSurgeryPaidInCash = o => { const sg = (typeof (o && o.surg) === 'string' ? parseJsonOr(o.surg, {}) : o && o.surg) || {}; return Number((sg.m52d || {}).amt) > 0; };
/* nine1 (owner, 2026-12-24): the money of the surgery part S that is enough to go to surgery and be discharged, or null = the whole part. Option 3: its agreed %.
   Every other option: the agreed cash when it is 70% or more of the part (and not all of it), also while the cheque of the rest is not recorded yet; the cheques in
   hand before the surgery count for the rest, not for the cash; what is received after it: calculateAgreedCashAfterSurgery. A bounced cheque is not a missing one: then the whole part is asked for, as before */
function getSurgeryCashAgreed(d, S, total, b) {
  if (!(S > 0) || (b && b.cashAll)) return null; if (b && b.agreedNow !== undefined) return Math.min(S, b.agreedNow); /* the surgery has begun (calculateAgreedCashAfterSurgery) */ const pay = (d && d.pay) || {};
  if (isSeventyCashChoice(pay)) return Math.round(S * 0.7); /* to the toman, in an earlier plan too */
  if (isPartialCashOption(d)) return Math.min(S, roundPlanAmount(pay, S * getRequiredCashPercent(d) / 100, 1e5));
  if ((b && b.bounce > 0) || isCashDiscountActive(d, total)) return null;
  const typed = !isBlankValue(pay.cash), pct = typed ? Math.min(S, parseWholeNumber(pay.cash)) / S * 100 : isBlankValue(pay.cs) ? 0 : parseWholeNumber(pay.cs); if (!(pct >= 70 && pct < 100)) return null;
  /* the page asks for this cash rounded to the million (splitPay): who paid what the page asked for is never short */
  const cash = typed ? Math.min(S, parseWholeNumber(pay.cash)) : Math.min(roundPlanAmount(pay, S * pct / 100), roundPlanAmount(pay, S * pct / 100, 1e5));
  return Math.min(S, cash + Math.max(0, Number(b && b.waitB) || 0));
}
/* how much more than getSurgeryCashAgreed the page asked for: it rounds the agreed cash of an older plan to the million */
function getAgreedCashRoundingGap(d, S) { const pay = (d && d.pay) || {}; if (isPartialCashOption(d) || !isBlankValue(pay.cash)) return 0; const c = S * parseWholeNumber(pay.cs) / 100; return Math.max(0, Math.min(S, roundPlanAmount(pay, c)) - Math.min(S, roundPlanAmount(pay, c, 1e5))); }
/* ---- the three changes reception (or the consultant) makes to a confirmed plan —
   recordChosenBrand, recordChosenPlan, changePaymentTerms — never store whatever total the page sends. The plan form's price calculation lives
   in the page, so the server redoes what the stored plan allows and refuses every other amount: the cash discount (the page's rule: the plan's
   percent or 5, only with 100% cash, rounded like the page: roundCashDiscount), brand tariff x implants, and for another plan the amounts that the consultant's
   confirmation stored (data.q7t). A lower total may not fall under what the patient has paid. Each action writes the total before and after to
   the history, moves the version (data.updatedAt) and keeps «آخرین مبلغ پذیرفته‌شده» (data.ctot, written at data.ctotAt) in step. ---- */
const PLAN_TOTAL_MISMATCH_ERROR = 'مبلغ طرح با حساب سرور نمی‌خواند؛ صفحه را تازه کنید. اگر باز هم ثبت نشد، مشاور طرح را دوباره تأیید کند.';
const PAID_ABOVE_TOTAL_ERROR = 'بیمار بیشتر از مبلغ تازه‌ی طرح پرداخته است؛ این تغییر را مشاور در فرم طرح ثبت کند.';
const PLAN_AMOUNT_MISSING_ERROR = 'مبلغ این طرح در سرور ثبت نشده است؛ مشاور طرح را یک بار دیگر تأیید کند، بعد طرح را انتخاب کنید.';
const parseWholeNumber = v => Number(toEnglishDigits(String(v == null ? '' : v)).replace(/[^\d]/g, '')) || 0; /* the page's num() */
const isBlankValue = v => v === undefined || v === null || String(v).trim() === '';
const getCashDiscountPercent = pay => pay.disc === undefined || String(pay.disc).trim() === '' ? 5 : Math.min(100, parseWholeNumber(pay.disc)); /* the page's discPct() */
/* the page's discOn() from the stored plan: a discount percent and 100% cash (a typed cash amount that covers the total, or cs / cp = 100) */
/* cl15 #9 (owner, 2026-12-12): the cash discount is for the surgery part only, when the surgery part is 100% cash; the prosthesis terms do not matter.
   A typed cash amount gives it when it covers the stored surgery part (data.parts.S, after its discount), else the whole total */
function isCashDiscountActive(d, total) {
  const p = (d && d.pay) || {}; if (!(getCashDiscountPercent(p) > 0)) return false;
  /* option 3 has no typed cash (a confirmation stores none): an amount kept there by an earlier choice of the brand or plan is its % of the whole plan, not 100% cash */
  if (!isBlankValue(p.cash) && !isPartialCashOption(d)) { const S = d.parts && Number(d.parts.S) >= 0 && Number(d.parts.S) + Number(d.parts.P || 0) > 0 ? Number(d.parts.S) : total; return parseWholeNumber(p.cash) >= S; }
  const cs = isBlankValue(p.cs) ? (p.opt === '1' ? 30 : 50) : Math.min(100, parseWholeNumber(p.cs));
  return cs >= 100;
}
/* the surgery part of a total g: the page's parts (gross, before the cash discount) when sent, else the stored parts scaled to g, else all of g */
function getSurgeryPartAmount(d, g, rq) {
  const N = v => Math.round(Number(v)), s = rq && N(rq.S), p = rq && N(rq.P);
  if (rq && Number.isFinite(s) && s >= 0 && Number.isFinite(p) && p >= 0 && Math.abs(s + p - g) <= 1) return Math.min(g, s); /* the page split only when it adds up to the plan */
  const ps = d && d.parts && Number(d.parts.S), pp = d && d.parts && Number(d.parts.P);
  if (Number.isFinite(ps) && Number.isFinite(pp) && ps >= 0 && pp >= 0 && ps + pp > 0 && d.pay && d.pay.m50o && pp <= g) return g - pp; /* cl15 #9: in «نقدی کامل» the prosthesis part is never discounted, so it is the same in the gross and the cash total */
  if (Number.isFinite(ps) && Number.isFinite(pp) && ps >= 0 && pp >= 0 && ps + pp > 0) return Math.min(g, Math.round(g * ps / (ps + pp)));
  return g;
}
/* the amounts g that give t after the cash discount of the terms pay (the discount is rounded, so two neighbours can fit) */
function findAmountsBeforeDiscount(t, pct, pay) {
  if (!(pct > 0)) return [t]; if (pct >= 100) return [];
  const g0 = t / (1 - pct / 100), k0 = Math.round((g0 - t) / 1e6), out = [];
  for (let k = Math.max(1, k0 - 2); k <= k0 + 2; k++) { const g = t + k * 1e6; if (g - roundCashDiscount(pay, g * pct / 100) === t) out.push(g); }
  for (let g = Math.round(g0) - 2; g <= Math.round(g0) + 2; g++) if (g - roundCashDiscount(pay, g * pct / 100) === t && !out.includes(g)) out.push(g);
  return out;
}
/* implants of one stored plan that are priced with the plan's brand (implant row + overdenture bases, counted like the page); sp = selected
   teeth with a «موارد خاص» row, which the page may price apart; bp = the brand tariffs stored in the plan */
function summarizeImplantUnits(S) {
  const x = (S && S.imp) || {}, arr = v => Array.isArray(v) ? v : Object.keys(v || {}).filter(k => v[k]), tooth = k => /^[UL][RL]\d$/.test(k);
  let jc = { U: parseWholeNumber((x.jc || {}).U), L: parseWholeNumber((x.jc || {}).L) }, teeth = arr(x.sel).filter(tooth); const c0 = parseWholeNumber(x.cnt);
  if (c0 && !jc.U && !jc.L) { jc = { U: Math.min(14, c0), L: c0 > 14 ? Math.min(14, c0 - 14) : 0 }; teeth = []; }
  const tj = j => teeth.filter(k => k[0] === j).length; let n = 0;
  ['U', 'L'].forEach(j => { n += jc[j] ? (x.lock ? jc[j] : Math.min(14, jc[j] + tj(j))) : tj(j); });
  const sp = {}; if (x.ip && x.ip.m43) (Array.isArray(x.sp) ? x.sp : []).forEach(r => { if (r && tooth(r.k) && teeth.includes(r.k) && !jc[r.k[0]]) sp[r.k] = 1; });
  n += arr(((S && S.ovd) || {}).sel).reduce((a, k) => a + parseWholeNumber(String(k).split(':')[1]), 0);
  return { n, sp: Object.keys(sp).length, bp: x.bp || {} };
}
/* a general discount v in toman, split by the surgery part S and the prosthesis part P before it (the page's calcPlanTotals) */
const splitFixedDiscount = (S, P, v) => { const d = Math.min(S + P, v), dS = S + P > 0 ? Math.round(d * S / (S + P)) : 0; return { dS, dP: Math.min(P, d - dS) }; };
/* the parts before that discount which leave s and p after it (rounded, so neighbours can fit) */
function findPartsBeforeFixedDiscount(s, p, v) {
  if (!(s + p > 0)) return []; const G = s + p + v, S0 = Math.round(s * G / (s + p)), w = Math.min(20, Math.ceil(G / (s + p)) + 1), out = [];
  for (let S = Math.max(0, S0 - w); S <= Math.min(G, S0 + w); S++) { const x = splitFixedDiscount(S, G - S, v); if (S - x.dS === s && G - S - x.dP === p) out.push({ S, P: G - S }); }
  return out;
}
/* the totals the page can reach when brand b replaces «برند بعداً» (priced with the cheapest brand) on a plan of total t0:
   t0 + implants x (tariff of b - cheapest tariff), under the plan's own «تخفیف کلی» percent and cash discount. A brand the stored plan has no
   tariff for (plans older than that brand) is priced like the page does: today's tariff of the settings, Root 21,000,000 when that is empty.
   A general discount in toman is split by the parts, so the tariff of b moves the split and with it the cash discount: followed for a plan counted to the
   toman; in the others the rounding of the cash discount to the million covers it */
function listPossibleBrandTotals(d, t0, b, fb, hd) {
  const I = summarizeImplantUnits(d.s), bp = k => parseWholeNumber(I.bp[k] !== undefined ? I.bp[k] : ((fb && fb[k]) || (k === 'rt' ? 21000000 : 0))), lo = Math.min(...IMPLANT_BRAND_CODES.map(bp)), pay = d.pay || {}, pct = getCashDiscountPercent(pay), on = isCashDiscountActive(d, t0);
  const gv = Number(toEnglishDigits(String(pay.gdv == null ? '' : pay.gdv)).replace(/[^\d.]/g, '')) || 0, gp = gv && pay.gdm === 'p' ? Math.min(100, gv) : 0, ga = gv && !gp && on && isExactCashDiscount(pay) ? Math.round(gv) : 0, list = [];
  /* cl15 #9: the discount is of the surgery part only — the stored parts give the surgery part after its discount (S) and the prosthesis part (P) */
  const pS = d.parts && Number(d.parts.S) >= 0 && Number(d.parts.P) >= 0 && Number(d.parts.S) + Number(d.parts.P) > 0 ? Number(d.parts.S) : t0, pP = Math.max(0, t0 - pS);
  const H = Math.min(pS, getPlanHealingAmount(d, null, hd)); /* td4: the ticked healing is in the surgery part undiscounted */
  for (const s0 of (on ? findAmountsBeforeDiscount(pS - H, pct, pay).map(u => u + H) : [pS])) for (let k = 0; k <= I.sp; k++) {
    const dl = Math.max(0, I.n - k) * (bp(b) - lo), before = ga ? findPartsBeforeFixedDiscount(s0 - H, pP, ga) : [];
    const parts = before.length ? before.map(x => { const S = x.S + dl, c = splitFixedDiscount(S, x.P, ga); return [S - c.dS + H, x.P - c.dP]; }) : [[s0 + dl - Math.round(dl * gp / 100), pP]];
    for (const [s1, p1] of parts) { const cut = roundCashDiscount(pay, Math.max(0, s1 - H) * pct / 100); list.push(s1 + p1 - (on && (isBlankValue(pay.cash) || parseWholeNumber(pay.cash) >= s1 - cut) ? cut : 0)); }
  }
  return { list, slack: gp ? 2 : on && isExactCashDiscount(pay) ? 1 : 0 }; /* exact amounts: two neighbours before the discount can end a toman apart */
}
/* the amount of plan no. i + 1 with brand b that the consultant's confirmation stored (data.q7t); 0 = not stored */
function getStoredPlanAmount(d, i, b) { const q = Array.isArray(d.q7t) ? d.q7t[i] : null; return q && q.t && Number(q.t[b]) > 0 ? Number(q.t[b]) : 0; }
/* confirm: the amounts of the plans the patient may still choose («ارجاع به پذیرش»), as the consultant's page sent them — one entry per plan;
   p = that plan has a prosthesis part (getPlanTotalAfterCashDiscount: the consultant's terms may give the cash discount only through it) */
function cleanPlanAmountSheet(q, d) {
  const n = d ? 1 + ((Array.isArray(d.sx) && d.sx.length) ? d.sx.length : (d.s2 ? 1 : 0)) : 0;
  if (!Array.isArray(q) || q.length < 2 || q.length > 12 || q.length !== n || !(d.pay && d.pay.plater)) return null;
  const N = v => { const m = Math.round(Number(v)); return Number.isFinite(m) && m >= 0 && m < 1e13 ? m : 0; };
  return q.map(x => { const o = { t: {} }; Object.keys((x && x.t) || {}).filter(isImplantGroupKey).slice(0, 80).forEach(k => { if (x.t[k] != null) o.t[k] = N(x.t[k]); }); if (x && (x.p === 0 || x.p === 1)) o.p = x.p; return o; });
}
/* the page's cash discount of a total g with the terms pay (changePaymentTerms «نقدی کامل», and recordChosenPlan while the file is in that mode): g less the rounded discount */
/* cl15 #9: S = the surgery part of g (the only part the discount is taken from); without S, all of g */
/* td4 (owner, 2026-12-21): H = the ticked healing in that surgery part (getPlanHealingAmount): a deposit, never discounted */
const applyCashDiscount = (pay, g, S, H) => g - roundCashDiscount(pay, Math.max(0, Math.min(g, S == null ? g : S) - (Number(H) || 0)) * getCashDiscountPercent(pay || {}) / 100);
/* the parts stored with a total t, from the parts the page sends (S0, P0: after the general discount, before the cash discount), as a confirmation stores them
   (the page's splitSurgeryProsthesisPaid): when t is their sum less the plan's cash discount, all of it is off the surgery part. s, hd: as getPlanHealingAmount */
function splitTotalByPart(d, S0, P0, t, s, hd) {
  if (!(S0 + P0 > 0)) return null;
  if (S0 + P0 > t && P0 <= t && applyCashDiscount(d.pay, S0 + P0, S0, getPlanHealingAmount(d, s, hd)) === t) return { S: t - P0, P: P0 };
  const S = Math.round(S0 * t / (S0 + P0)); return { S, P: t - S };
}
/* the ticked healing a plan view (s: plan 1 by default, or a second plan) holds in its surgery part, at the tariff stored in that plan (plans/treatment-type-change.js) */
/* hd: the settings healing tariff (getHealingTariff(db, null)), used when the plan has none, as getHealingTariff and the page */
const getPlanHealingAmount = (d, s, hd) => { try { const v = { s: s || (d && d.s), h: d && d.h }, a = ownHealingPrice(v); return planHealingForType(v, !!(v.h && v.h.iOnly), a !== null ? a : Number(hd) || 0); } catch (e) { return 0; } };
/* the consultant's terms of a file that reception put on «نقدی کامل» (pay.m50o keeps them) */
function getConsultantPayTerms(pay) { const q = Object.assign({}, pay || {}), k = (pay && pay.m50o) || {}; PAYMENT_TERM_FIELDS.forEach(x => { if (k[x] !== undefined) q[x] = k[x]; else delete q[x]; }); delete q.m50o; return q; }
/* the amount g of a plan under the consultant's terms becomes this in «نقدی کامل»: the cash discount, unless those terms gave the discount already.
   Terms of 100% cash for the surgery part only (cs 100, cp under 100) gave it exactly to a plan without a prosthesis part: this is decided for
   plan no. i + 1 itself — the mark p the consultant's confirmation stored with its amount (data.q7t), else for plan 1 its stored parts, else the
   parts the page sends for that plan (rq) */
function getPlanTotalAfterCashDiscount(d, g, i, rq, hd) {
  const q = Array.isArray(d.q7t) ? d.q7t[i || 0] : null, P = q && (q.p === 0 || q.p === 1) ? q.p : !i ? Number(d.parts && d.parts.P) || 0 : Number(rq && rq.P) || 0;
  return isCashDiscountActive({ pay: getConsultantPayTerms(d.pay), parts: { P } }, g) ? g : applyCashDiscount(d.pay, g, getSurgeryPartAmount(d, g, rq), getPlanHealingAmount(d, i ? ((Array.isArray(d.sx) && d.sx[i - 1]) || d.s2) : d.s, hd));
}
/* the time of reception's last change of the total (changePaymentTerms / recordChosenBrand / recordChosenPlan) */
const getLastTotalChangeTime = d => { const p = (d && d.pay) || {}; return [p.m50At, p.blAt, p.plAt].filter(x => typeof x === 'string' && x).sort().pop() || ''; };
/* a row written before fa1 J whose accepted amount (ctot) cannot be read from the parts: the edit was opened before reception's last change */
const needsTotalChangeHistory = d => !!(d && d.fx4chg && d.ctot != null && !d.ctotAt && getLastTotalChangeTime(d) && !(String(d.fx4chg.at || '') > getLastTotalChangeTime(d)));
/* for such rows: reception's changes since the last confirmation, from the history the actions wrote (events) — { plan id: [{ at, x, y }] }, x / y = the
   total before / after when the line says it (changePaymentTerms always did: «جمع طرح از X به Y»; recordChosenBrand before fa1 only «جمع طرح Y»; recordChosenPlan before fa1 nothing) */
async function loadTotalChangeHistory(db, ids) {
  const out = {}; ids = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90), q = part.map(() => '?').join(',');
    let rows = []; try { rows = (await db.prepare(`SELECT plan, at, kind, detail FROM events WHERE plan IN (${q}) AND kind IN ('confirm','m50PayMode','genDisc','pl10Brand','q7Plan','discExact') AND undone=0 ORDER BY at`).bind(...part).all()).results || []; } catch (e) { rows = []; }
    for (const r of rows) { const L = out[r.plan] = out[r.plan] || []; if (r.kind === 'confirm') { L.length = 0; continue; }
      const s = String(r.detail || ''), m = s.match(/جمع طرح از (\d+) به (\d+)/), u = !m && s.match(/جمع طرح (\d+) \(بدون تغییر\)/), y = !m && !u && s.match(/جمع طرح (\d+)/);
      L.push({ at: String(r.at || ''), x: m ? Number(m[1]) : u ? Number(u[1]) : null, y: m ? Number(m[2]) : u ? Number(u[1]) : y ? Number(y[1]) : null }); } }
  return out;
}
/* «آخرین مبلغ پذیرفته‌شده» of a plan with an open edit: data.ctot — but rows written before fa1 J kept the older amount there when reception
   changed the total after the confirmation. Edit opened after that change: the two parts were rewritten by it and add up to the amount the patient
   accepted. Edit opened before it: the history ev (loadTotalChangeHistory) is followed from ctot — before the edit every new total was accepted, after it only a change
   of the accepted amount itself (before = accepted); a line without the amounts there leaves ctot as it is */
function resolveAcceptedTotal(d, ev) {
  const c = Number(d.ctot) || 0, a = getLastTotalChangeTime(d);
  if (!a || d.ctotAt || !d.fx4chg) return c;
  const ch = String(d.fx4chg.at || '');
  if (ch > a) { if (!d.parts) return c; const s = (Number(d.parts.S) || 0) + (Number(d.parts.P) || 0); return s > 0 ? s : c; }
  if (!Array.isArray(ev) || !ev.length) return c;
  let v = c;
  for (const e of ev) {
    if (e.at < ch) { v = e.y; continue; } /* no edit open: the new total was the accepted amount */
    if (v == null || e.x == null || e.y == null) return c;
    if (e.x === v) v = e.y;
  }
  return v == null || !(v > 0) ? c : v;
}
/* the three actions: version and accepted amount follow the new total (called before the parts / pay marks of d are rewritten).
   The version is the page's clock at the last save, which may be ahead of the server: it only ever moves forward. ev = loadTotalChangeHistory of this plan for a needsTotalChangeHistory row */
function recordNewPlanTotal(d, old, total, now, ev) {
  { const v = String(d.updatedAt || ''), t = Date.parse(v); d.updatedAt = now > v || !Number.isFinite(t) ? now : new Date(t + 1).toISOString(); }
  if (d.ctot == null) return;
  const acc = d.fx4chg ? resolveAcceptedTotal(d, ev) : old; d.ctot = acc === old ? total : acc; d.ctotAt = now; /* an open edit with its own new total: the accepted amount stays */
}
const loadTotalHistoryIfNeeded = async (db, id, d) => needsTotalChangeHistory(d) ? ((await loadTotalChangeHistory(db, [id]))[id] || []) : null;
/* a lower total may not make (more of) what the patient paid, less refunds, stand above the plan: the balance after the step (d as the action will
   store it, accepted amount included — with an open edit the debt is the accepted amount, not the total) against the balance now */
async function wouldIncreaseCredit(db, o, total, d, ev) {
  const old = Number(o.total) || 0; if (!(total < old)) return false;
  const d1 = JSON.parse(JSON.stringify(d)); recordNewPlanTotal(d1, old, total, nowIso(), ev);
  const b0 = await loadPatientBalance(db, o), b1 = await loadPatientBalance(db, Object.assign({}, o, { total, data: JSON.stringify(d1) })); return b1.credit > b0.credit;
}
const GROUP_TARIFF_MISSING_ERROR = 'این گروه ایمپلنت تعرفه ندارد؛ مشاور یا مدیر اول تعرفه‌اش را در تنظیمات بنویسد.';
/* a plan that takes an added group it was not priced with keeps the tariff of today, so its amounts stay when the settings change. false = the group has no tariff */
function setPlanGroupTariff(d, b, settings) {
  if (!isAddedGroupKey(b)) return true; const x = d.s && d.s.imp; if (x && parseWholeNumber((x.bp || {})[b])) return true;
  const v = getGroupTariff(settings, b); if (!v) return false; if (x && typeof x === 'object') x.bp = Object.assign({}, x.bp, { [b]: String(v) }); return true;
}
/* reception (or the consultant) records the brand the patient chose later */
async function recordChosenBrand(db, req, role) {
  /* All on X takes only the brands its plan allows */
  try { const o = await getRow(db, String(req && req.id || '')); const B = o ? getAllOnXBrands(parseJsonOr(o.data, {}) || {}) : null;
    if (B && !B.includes(String(req.brand || ''))) return { ok: false, error: B.includes('ko') ? 'برای All on X فقط برند ایتالیایی یا کره‌ای.' : 'برای All on X این بیمار فقط برند ایتالیایی (در طرح «کره‌ای هم مجاز» زده نشده).' }; } catch (e) { console.error('td2 aox brand', e && e.message); }
  if (!['staff', 'consultant'].includes(role)) return { ok: false, error: 'این کار با منشی یا مشاور است.' };
  const o = await getRow(db, String(req.id || '')); if (!o) return { ok: false, error: 'این بیمار پیدا نشد.' };
  if (!['confirmed', 'modified'].includes(o.status)) return { ok: false, error: 'طرح این بیمار تأیید نشده است.' };
  const d = parseJsonOr(o.data, {}) || {}; if (!(d.pay && d.pay.blater && d.brand === 'ref')) return { ok: false, error: 'برند این بیمار قبلاً تعیین شده است.' };
  const b = String(req.brand || ''); const settings = await readSettings(db); if (!isImplantGroup(settings, b)) return { ok: false, error: 'برند را انتخاب کنید.' }; if (!setPlanGroupTariff(d, b, settings)) return { ok: false, error: GROUP_TARIFF_MISSING_ERROR };
  const N = v => Math.round(Number(v)), total = N(req.total), S0 = N(req.parts && req.parts.S), P0 = N(req.parts && req.parts.P);
  if (![total, S0, P0].every(v => Number.isFinite(v) && v >= 0 && v < 1e13) || !total) return { ok: false, error: 'مبلغ طرح درست نیست.' };
  /* fa1 J: only the amount of this brand — the one the confirmation stored, else the old total + implants x the tariff difference */
  const old = Number(o.total) || 0, hd = await getHealingTariff(db, null), sh = getStoredPlanAmount(d, 0, b), bt = sh ? null : listPossibleBrandTotals(d, old, b, ((settings.prices || {}).imp || {}).bp, hd);
  if (sh ? total !== sh : !bt.list.some(v => Math.abs(v - total) <= bt.slack)) return { ok: false, error: PLAN_TOTAL_MISMATCH_ERROR };
  const ev = await loadTotalHistoryIfNeeded(db, o.id, d); if (await wouldIncreaseCredit(db, o, total, d, ev)) return { ok: false, error: PAID_ABOVE_TOTAL_ERROR };
  const now = nowIso(), who = (req._user && req._user.name) || ({ staff: 'منشی', consultant: 'مشاور' })[role];
  recordNewPlanTotal(d, old, total, now, ev);
  d.brand = b; d.pay.blater = 0; d.pay.blBy = trimToLength(who, 60); d.pay.blAt = now;
  d.parts = splitTotalByPart(d, S0, P0, total, null, hd) || d.parts;
  await db.batch([db.prepare('UPDATE plans SET data=?, total=?, updatedAt=? WHERE id=?').bind(JSON.stringify(d), total, now, o.id),
    db.prepare("INSERT INTO events (id,plan,at,user,role,kind,cat,title,detail,undo,undone) VALUES (?,?,?,?,?,?,?,?,?,'',0)").bind(uuid(), o.id, now, trimToLength(who, 60), role, 'pl10Brand', 'fin', 'برند بیمار انتخاب شد', trimToLength('برند ' + getImplantGroupName(settings, b) + ' · جمع طرح از ' + old + ' به ' + total, 300)), bumpQueueVersion(db)]);
  return { ok: true, brand: b, total, was: old };
}
