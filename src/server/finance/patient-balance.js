/* the balance of a patient, the same for every place (file, debtors / creditors, gate, refund cap) */
const TREATED_QUEUES = ['surgdone', 'surgpart'];
const isTreatmentStarted = o => Number(o.surgN) > 0 || !!(o.pros && o.pros !== '' && !isNewProsthesisOnly(o.pros)) || TREATED_QUEUES.includes(o.queue || '');
/* the patient's balance from the plan row, its payments and its refunds (calculatePatientBalance); the invoices outside the plan are loaded first */
/* o._money = [payments, refunds] of a row whose money was read already with many others (loadBalanceBadges) */
async function loadPatientBalance(db, o) {
  await loadOutsidePlanTotals(db);
  const [p, r] = o._money || await db.batch([db.prepare("SELECT id, kind, amount, st, part, at, upd, note FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st, at FROM refunds WHERE plan=?').bind(o.id)]);
  { const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}); if (needsTotalChangeHistory(d)) o = Object.assign({}, o, { _j1ev: (await loadTotalChangeHistory(db, [o.id]))[o.id] || [] }); } /* fa1 J: an older accepted amount read from the history */
  if (needsFirstDiscountTime(o.surg)) o = Object.assign({}, o, { _discountAt: (await loadFirstDiscountTimes(db, [o.id]))[o.id] });
  return calculatePatientBalance(o, p.results, r.results);
}
/* debtors and creditors from the same balance; a patient with a credit of the surgery part and the prosthesis part still to pay is in both, so debts less credits are the balances */
async function listDebtorsAndCreditors(db, role) {
  await loadOutsidePlanTotals(db);
  const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans`), db.prepare(`SELECT id, plan, kind, amount, st, part, at, upd, note FROM pays WHERE st<>'del'`), db.prepare('SELECT plan, amount, st, at FROM refunds')]);
  const P = {}, R = {}; pa.results.forEach(p => (P[p.plan] = P[p.plan] || []).push(p)); rf.results.forEach(x => (R[x.plan] = R[x.plan] || []).push(x));
  const debt = [], cred = [];
  { const need = pl.results.filter(o => String(o.data || '').includes('"fx4chg"') && needsTotalChangeHistory(parseJsonOr(o.data, {}) || {})); if (need.length) { const E = await loadTotalChangeHistory(db, need.map(o => o.id)); need.forEach(o => { o._j1ev = E[o.id] || []; }); } } /* fa1 J */
  { const need = pl.results.filter(o => needsFirstDiscountTime(o.surg || '')); if (need.length) { const at = await loadFirstDiscountTimes(db, need.map(o => o.id)); need.forEach(o => { o._discountAt = at[o.id]; }); } }
  for (const o of pl.results) {
    const ps = P[o.id] || [], rs = R[o.id] || []; if (!ps.length && !rs.length && !['confirmed', 'modified'].includes(o.status || '')) continue;
    const d = parseJsonOr(o.data, {}) || {}, b = calculatePatientBalance(Object.assign({}, o, { data: d, surg: parseJsonOr(o.surg, {}) || {} }), ps, rs), ph = role === 'manager' ? '' : (((d.h) || {}).phone || '');
    const started = b.paid > 0 || b.wait > 0 || b.treated;
    if (b.owed > 0 && started && b.total > 0 && !b.hold) debt.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, wait: b.wait, rest: b.owed, q: o.queue || '' });
    if (b.credit > 0 || b.creditW > 0) cred.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, credit: b.credit, creditW: b.creditW, rfOpen: b.rfOpen, q: o.queue || '' });
  }
  debt.sort((x, y) => y.rest - x.rest); cred.sort((x, y) => y.credit + y.creditW - x.credit - x.creditW);
  return { debt, cred };
}

const isNewProsthesisOnly = pros => { const p = parseJsonOr(pros, null); return !!(p && p.pOnly && p.stage === 'impr' && (p.log || []).length <= 1); };

/* ---- M4: invoices for services outside the plan (category «سایر» and parts sold) are owed in the patient's file too ---- */
let OUTSIDE_PLAN_TOTALS = null, OUTSIDE_PLAN_LOADED_AT = 0;
async function loadOutsidePlanTotals(db) {
  if (OUTSIDE_PLAN_TOTALS && Date.now() - OUTSIDE_PLAN_LOADED_AT < 60000) return; const X = {};
  try { await initInvoiceLinkColumns(db); const rows = (await db.prepare(`SELECT plan, lines, total, discC, discD, parts, cd, cr FROM fin_inv WHERE st='ok' AND plan NOT LIKE 'x:%'`).all()).results;
    const part = r => { const L = Array.isArray(r.lines) ? r.lines : parseJsonOr(r.lines, []) || [], tot = Number(r.total) || 0, oa = L.filter(l => l && l.cat === 'o' && !isOtherServiceLine(l) /* td2: «سایر خدمات» of a surgery session are in the surgery amount already */).reduce((s, l) => s + (Number(l.amt) || 0), 0), parts = Number(r.parts) || 0;
      const cd = (parseJsonOr(r.cd, null) || {}).f ? getInvoiceCashDiscount(r) : 0; /* the discount given on the file is of the surgery only and is in surg.waived already */
      return Math.max(0, (tot > 0 ? Math.round(oa * (tot - (Number(r.discC) || 0) - (Number(r.discD) || 0) + cd) / tot) : 0) + parts); };
    for (const r of rows) { const x = signedInvoiceFigure(r, part); if (x) X[r.plan] = (X[r.plan] || 0) + x; } } catch (e) { }
  OUTSIDE_PLAN_TOTALS = X; OUTSIDE_PLAN_LOADED_AT = Date.now();
}
/* the patient's balance from the plan row, its payments and its refunds */
function calculatePatientBalance(o, pays, rfs) {
  const r = planBalance(o, pays, rfs);
  addMissingCrownsOutsidePlan(r, o);
  addOutsidePlanInvoices(r, o);
  const sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {});
  subtractReturnedHealing(r, sg);
  addOpenOtherServices(r, sg);
  addOpenHealing(o, r, sg, pays);
  const ahead = prosthesisPaidAsSurgery(o, r, pays, rfs); if (ahead) { r.prosAhead = ahead.all; r.prosAheadLate = ahead.late; }
  const cash = calculateAgreedCashAfterSurgery(o, r, pays); if (cash !== null) { r.agreedNow = cash.due; r.diffPays = cash.diffPays; }
  addCreditAndOwed(o, r, pays, rfs);
  return r;
}
/* owner, 2026-12-24: money above the cost is the patient's credit, with cheques in the plan too. credit = the part that is there in received money (refunds and
   transfers take from it); creditW = the part that stands on cheques still waiting: shown as credit everywhere, given back or moved once they are cashed */
const waitingCreditNote = b => 'بستانکاری ' + formatPersianNumber(b.credit + b.creditW) + ' تومانی این بیمار' + (b.credit > 0 ? ' فعلاً تا ' + formatPersianNumber(b.credit) + ' تومان قابل استرداد یا انتقال است؛ بقیه' : '') + ' بعد از وصول چک‌های در راه قابل استرداد یا انتقال می‌شود.';
/* nine1 (owner, 2026-12-24): what the surgery part and the prosthesis part cost now. The surgery page counts the crowns of the work done in the surgery cost (sg.prs), so a surgery
   difference (sg.diff) can hold a change of the prosthesis: that change (dP) belongs to the prosthesis part. S0 / P0 = the parts of the plan (P0 null: a plan without
   parts); r = the balance. Forgiven money is of the surgery work first; wP: what of it is of the prosthesis part. S + P is always the plan with its difference: only the split is told here, no total changes */
/* the prosthesis part of the plan as it was at the surgery (sg.prosPlan). A surgery recorded by an earlier version: the plan's own; when the total changed since, the plan of the surgery (sg.planned) less
   the surgery part, if the crowns of the sessions are exactly that (all of them were recorded). Otherwise the larger of the two: the smaller one would call prosthesis money the patient never paid a
   surplus of the surgery */
function prosthesisPartAtSurgery(sg, T, S0, P0) {
  if (sg.prosPlan != null) return Number(sg.prosPlan) || 0; const then = (Number(sg.planned) || 0) - S0;
  return !(Number(sg.planned) > 0) || Number(sg.planned) === T || then < 0 ? P0 : (Number(sg.prs) || 0) === then ? then : Math.max(then, P0);
}
/* the total the parts of the plan (data.parts) belong to: a change of the plan the patient has not accepted yet has its new total already, but still the parts of the accepted one */
const totalOfPlanParts = (o, d) => Math.max(0, d.fx4chg && d.ctot != null ? resolveAcceptedTotal(d, o._j1ev) : Number(o.total) || 0);
function calculatePartCosts(o, r) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), T = totalOfPlanParts(o, d);
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0, S0 = pt ? (pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : pS) : T, P0 = pt && pS + pP > 0 ? Math.max(0, T - S0) : null;
  const diff = Number(r.diff) || 0, prs = Number(sg.prs), waived = Number(r.waived) || 0; let dP = 0;
  if (P0 !== null && diff && !sg.arc && sg.prs != null && Number.isFinite(prs)) { dP = Math.round(prs - prosthesisPartAtSurgery(sg, T, S0, P0)); if ((Number(sg.actual) || 0) - (Number(sg.planned) || 0) !== diff) dP = diff > 0 ? Math.min(diff, Math.max(0, dP)) : 0; /* going on again after its end: the difference is of the end before */ }
  const free = waived - (Number((sg.m52d || {}).amt) || 0), wP = Math.min(Math.max(0, dP), Math.max(0, free - Math.max(0, diff - dP)));
  return { S0, P0: P0 || 0, dP: dP - wP, wP, S: Math.max(0, S0 + diff - dP - (waived - wP) - (Number(r.hlBack) || 0) + (Number(r.healOpen) || 0)), P: Math.max(0, (P0 || 0) + dP - wP), missing: Math.max(0, -(P0 || 0) - dP) };
}
/* a plan whose prosthesis part left it (or became cheaper) in an earlier version after the surgery: the crowns the sessions had less than that part are not taken off the surgery cost
   (now the amounts of the surgery day move with the plan: moveSurgeryCostWithPlan) */
function addMissingCrownsOutsidePlan(r, o) {
  const x = r.lost ? 0 : calculatePartCosts(o, r).missing; if (!(x > 0)) return;
  r.total += x; r.rest += x; r.credit = balanceCredit(r);
}
const balanceCredit = r => r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen);
/* the time the first session of the surgery was recorded (a paper course is not the surgery of the plan), '' before it */
function firstSurgeryTime(sg) { return sg.arc ? '' : siteSurgeryTime(sg); } /* savedAt: the clock of the server, like the time of a payment */
/* money recorded for the surgery part (or without a part) that paid the prosthesis part of the plan ahead: { all, late } or null. What came before the surgery is of the plan as it was
   then: its surgery part first, then its prosthesis part; only what is above both is for a later difference. late: the same for a file paid in full after the surgery and before its cost
   changed (a correction): what is above the surgery part and the difference settled by then. Any other money after the surgery is for the surgery part with its difference first */
function prosthesisPaidAsSurgery(o, r, pays, rfs) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg); if (!t0 && !(r.diff > 0)) return null;
  const C = calculatePartCosts(o, r), room = C.P0 - (Number(r.gotP) || 0); if (!(room > 0)) return null;
  const arc = paperCourseMoney(d, r), P = (pays || []).filter(p => p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))), sum = f => P.reduce((s, p) => s + (f(p) ? Number(p.amount) || 0 : 0), 0) - arc, fit = v => Math.max(0, Math.min(room, v));
  const S1 = surgeryPartPaidFor(o, d, sg, C.S0, pays, rfs, t0); /* with what was paid for the surgery before it cost less */
  const early = t0 ? fit(paidAheadBefore(o, sg, S1, sum(p => p.part !== 'p' && isBeforeSurgery(p, t0)), sum(p => p.part !== 'p' && !isCreditMovedOut(p)))) : 0; let all = early;
  const t1 = !t0 ? '~' /* a difference without the time of a session: as if all came before it */ : sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '';
  if (t1 > t0 && sum(p => isBeforeSurgery(p, t1)) >= C.S0 + C.P0) {
    const settled = Number(sg.settledDiff) || 0, sp = sg.settlePaid, sw = sg.settledWas, was = t0 && sg.settledAt && String(sg.settledAt) < t1 ? settled : sp && sp.n === sg.settleN ? Number(sp.was) || 0 : sw && sw.n === sg.settleN ? Number(sw.was) || 0 : Number(sg.settleN) > 1 ? settled : 0;
    const free = Math.max(0, (Number(r.waived) || 0) - (Number((sg.m52d || {}).amt) || 0)); /* forgiven money was not paid */
    all = Math.max(early, fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t1)) - S1 - Math.max(0, Math.min(was, r.diff - C.dP) - free)));
  }
  return all > 0 ? { all, late: all - early } : null;
}
/* the payments of a paper file that were for its old course */
const paperCourseMoney = (d, b) => d.arc && d.fx4c && d.arc.vt != null ? Math.min(Number(b.arcOk) || 0, Number(d.arc.vt) || 0) : 0;
/* the money received by part { s, p } (cheques in hand too; prosthesisPaidAsSurgery is of p). Of a paper file, what was for its old course is taken off; refunds come first off the part that was paid above its
   cost, then off what was paid for the surgery above the plan (given back before the surgery cost more), then off the prosthesis part
   (the surgery part is paid first) */
function splitReceivedByPart(o, b) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), C = calculatePartCosts(o, b), rf = Number(b.rfPaid) || 0, arc = paperCourseMoney(d, b);
  const X = { p: Number(b.gotP) || 0 }; X.s = (Number(b.paid) || 0) + (Number(b.wait) || 0) + rf - arc - X.p; if (X.s < 0) { X.p += X.s; X.s = 0; }
  { const v = Math.min(X.s, Number(b.prosAhead) || 0); X.s -= v; X.p += v; }
  let left = rf; const off = (k, m) => { const v = Math.min(left, Math.max(0, X[k]), Math.max(0, m)); X[k] -= v; left -= v; }; off('s', X.s - C.S - (Number(b.othOpen) || 0)); off('p', X.p - C.P); off('s', X.s - Math.min(C.S0, C.S)); off('p', left); off('s', left);
  return X;
}
const isBeforeSurgery = (p, t0) => !p.at || String(p.at) < t0;
/* a cheque written from the payment terms of the plan (the plan's rows of the settlement sheet, the plan's cheque list) or by the instalment calculator */
const isPlanTermsCheque = p => p.kind === 'chq' && (/^ic-/.test(String(p.id || '')) || (/^cq-/.test(String(p.id || '')) && String(p.note || '').includes('از شرایط پرداخت طرح')));
/* nine1: once the surgery has begun, how much of the plan's surgery part (S0) counts as due for a plan with 70% or more agreed in cash (getSurgeryCashAgreed); null for the others.
   Money received before the surgery is of the plan. What comes after it is for what is owed now (x: the difference of the work done, an agreed cash that is short), unless it is
   the rest of the plan (r). Money is the rest when it is
   - what one day brought, exactly r (cash that is exactly x too is for x: it was asked for today);
   - a cheque of the plan's terms (isPlanTermsCheque), one of its equal cheques, or cheques that are more than x and nearly r;
   and never when it is exactly x, or a cheque larger than r. The money of the settlement form, and what closed a difference before (sg.diffPays), stays for x whatever the
   difference becomes later. So the plan's rest paid by its cheques, before or after the surgery, never closes the difference of the work done.
   { due, diffPays: the payments of the sheet that are for x } */
function calculateAgreedCashAfterSurgery(o, b, pays) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg); if (!t0) return null;
  const C = calculatePartCosts(o, b), mine = (pays || []).filter(p => p.part !== 'p' && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))).map(p => ({ a: Number(p.amount) || 0, p }));
  /* a plan cheque cashed only after the surgery was in hand on that day like one still waiting */
  const cashedLater = mine.reduce((s, v) => s + (v.p.kind === 'chq' && v.p.st === 'ok' && isBeforeSurgery(v.p, t0) && String(v.p.upd || '') >= t0 ? v.a : 0), 0);
  const cash = getSurgeryCashAgreed(d, C.S0, Math.max(0, Number(o.total) || 0), Object.assign({}, b, { waitB: b.waitB + cashedLater })); if (cash === null) return null;
  /* refunds, transfers to another file and the money of a paper course are taken off what was received before the surgery first */
  let pre = 0, off = mine.reduce((s, v) => s + Math.max(0, v.a), 0) - splitReceivedByPart(o, b).s - (Number(b.prosAheadLate) || 0) /* received after the surgery: judged below, not taken off what came before it */; const days = {}, own = [], closed = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), diffPays = [];
  for (const v of mine) { if (!(v.a > 0)) continue; const id = String(v.p.id || ''); if (isBeforeSurgery(v.p, t0)) pre += v.a; else if (id.startsWith('st-') || closed.has(id)) { own.push(v); if (closed.has(id)) diffPays.push(id); } else (days[tehranDay(v.p.at)] ||= []).push(v); }
  const cut = Math.min(Math.max(0, off), pre); pre -= cut; off = Math.max(0, off - cut);
  const base = Math.min(C.S0, Math.max(cash, pre)); let r = Math.max(0, Math.min(C.S0, C.S - (Number(b.healOpen) || 0)) - base), x = Math.max(0, C.S - r - pre); const rest = r;
  /* a plan confirmed before exact amounts: its page asked for the cash rounded to the million, so its cheques are smaller than r by this gap */
  const gap = Math.max(0, cash + getAgreedCashRoundingGap(d, C.S0) - base), n = String((d.pay || {}).opt) === '1' ? parseWholeNumber(d.pay.n1) : 1;
  const same = (m, k) => k > 0 && Math.abs(m - k) < 1, sum = L => L.reduce((s, v) => s + v.a, 0), isRest = m => same(m, r) || (gap > 0 && same(m, r - gap));
  /* one of the equal cheques of the rest: their number in the plan (shared out to 100,000), or two */
  const isShare = m => [rest, rest - gap].some(R => R > 0 && ((n > 1 && Math.abs(m - R / n) <= 1e5) || same(m, R / 2)));
  const payNow = L => { let m = sum(L); if (x > 0) L.forEach(v => { if (!closed.has(String(v.p.id)) && !String(v.p.id || '').startsWith('st-')) diffPays.push(String(v.p.id)); }); const v = Math.min(m, x); x -= v; r -= Math.min(r, m - v); };
  const payRest = L => { const m = sum(L), v = Math.min(m, r); r -= v; x -= Math.min(x, m - v); };
  payNow(own);
  for (const k of Object.keys(days).sort()) {
    let L = days[k]; const isCheque = v => v.p.kind === 'chq', all = sum(L);
    if (isRest(all) && (L.some(isCheque) || !same(all, x))) { payRest(L); continue; }
    if (same(all, x)) { payNow(L); continue; }
    const i = L.findIndex(v => same(v.a, x) && !(isCheque(v) && isRest(v.a))); if (i >= 0) { payNow([L[i]]); L = L.filter((v, j) => j !== i); }
    const now = L.filter(v => !isCheque(v)); if (isRest(sum(now)) && !same(sum(now), x)) payRest(now); else payNow(now);
    let Q = L.filter(isCheque); if (isRest(sum(Q))) { payRest(Q); continue; }
    Q = Q.filter(v => { if (!(v.a < r + 1 && (isRest(v.a) || isPlanTermsCheque(v.p) || isShare(v.a)))) return true; payRest([v]); return false; });
    const q = sum(Q); if (q > x && q < r + 1 && q >= r * 0.9) payRest(Q); else payNow(Q);
  }
  if (gap > 0 && rest > gap && r < gap + 1) r = 0; /* the plan's cheques are all here: the rounding is of the agreed cash */
  return { due: Math.min(C.S0, base + Math.max(0, rest - r)), diffPays };
}
/* the money received for the surgery part: its own, and what the prosthesis part received above its cost */
function receivedForSurgeryPart(o, b) { const X = splitReceivedByPart(o, b); return X.s + Math.max(0, X.p - calculatePartCosts(o, b).P); }
/* of the money received for the file (got), what counts for the surgery cost once the surgery has begun: the surgery part of the plan is paid by all of it first, as always; the more the
   surgery cost is not paid by the money of the prosthesis part. The header, the badge, the discharge and the settlement of the difference count alike */
function receivedForSurgeryCost(o, b, got) { return b.treated ? Math.min(got, Math.max(Math.min(got, calculatePartCosts(o, b).S0), receivedForSurgeryPart(o, b))) : got; }
/* the same once the surgery has begun, for the header, the badges and the list of receipts of the surgery part: a plan with 70% or more agreed in cash counts the money of the part only */
function receivedForSurgery(o, b, agreed) { const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}); return agreed ? receivedForSurgeryPart(o, b) : receivedForSurgeryCost(o, b, Math.max(0, b.paid + b.wait - paperCourseMoney(d, b))); }
/* what is still owed of the surgery part by the money of each part: prosthesis money pays it only with what is above the prosthesis part */
function surgeryPartOwedByPart(o, b) { return Math.max(0, calculatePartCosts(o, b).S + (Number(b.othOpen) || 0) - receivedForSurgeryPart(o, b)); }
/* the plan, the surgery cost difference, the payments and the refunds */
function planBalance(o, pays, rfs) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), tr = isTreatmentStarted(o);
  let T = d.fx4chg && d.ctot != null ? resolveAcceptedTotal(d, o._j1ev) : Number(o.total) || 0; /* fx5: a change not yet accepted is not owed (fa1 J: an accepted amount older than reception's change of the total is read from the parts or, o._j1ev, the history) */
  if (d.arc && d.fx4c && d.arc.vt != null) T += Number(d.arc.vt) || 0; /* a new plan confirmed on a paper file: the paper visits stay owed too */
  const diff = Number(sg.diff) || 0, waived = Number(sg.waived) || 0;
  let total = T + diff - waived;
  const lost = !tr && o.queue === 'lost', hold = !tr && !lost && !['confirmed', 'modified'].includes(o.status || ''); /* hold: not agreed yet, what was paid is a deposit */
  if (lost) total = 0;
  let ok = 0, wait = 0, bounce = 0, arcOk = 0, gotP = 0, waitB = 0; const t0 = firstSurgeryTime(sg);
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (p.st === 'ok') { ok += a; if (p.kind === 'arc') arcOk += a; } else if (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')) { wait += a; if (!t0 || (p.part !== 'p' && isBeforeSurgery(p, t0))) waitB += a; } /* tr: a part of a cheque in hand moved by a joint re-split */ else if (p.st === 'bounce') bounce += a; if (p.part === 'p' && (p.st === 'ok' || p.st === 'wait')) gotP += a; }
  let rfPaid = 0, rfOpen = 0; for (const r of rfs || []) { const a = Number(r.amount) || 0; if (r.st === 'paid') rfPaid += a; else if (r.st === 'open') rfOpen += a; }
  const paid = ok - rfPaid, rest = total - paid - wait;
  return { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk, gotP /* received for the prosthesis part */, waitB /* cheques in hand; once the surgery has begun only those of the surgery part that were in hand before it */ };
}
/* the invoices outside the plan (OUTSIDE_PLAN_TOTALS) are owed too */
function addOutsidePlanInvoices(r, o) {
  const x = (OUTSIDE_PLAN_TOTALS && OUTSIDE_PLAN_TOTALS[o.id]) || 0; if (!x) return;
  if (o._fx7gate && o._fx7gate !== 'deliv') { const used = Math.min(Math.max(0, r.paid), x); r.paid -= used; r.rest = r.total - r.paid - r.wait; return; } /* the plan's payment gate does not count money paid for other services */
  r.total += x; r.rest = r.total - r.paid - r.wait; r.credit = balanceCredit(r); r.xtra = x;
}
/* healing abutments the patient gave back (sg.hlBack) are not owed */
function subtractReturnedHealing(r, sg) {
  const back = Math.max(0, Number(sg.hlBack) || 0); if (!back || r.lost) return;
  r.total -= back; r.rest -= back; r.credit = balanceCredit(r); r.hlBack = back;
}
/* the healing of the sessions of a surgery not finished yet that the plan's total does not have is owed from its day on (owner, 2026-12-26); after the finish it is in the surgery
   difference. sinceSurgery: what was received for the surgery part since the first session (openHealingOwed) */
function addOpenHealing(o, r, sg, pays) {
  const a = r.lost ? 0 : sumPendingHealing(typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg); if (!(a > 0)) return;
  r.total += a; r.rest += a; r.credit = balanceCredit(r); r.healOpen = a;
  const t0 = firstSurgeryTime(sg); r.sinceSurgery = (pays || []).reduce((s, p) => s + (p.part !== 'p' && t0 && !isBeforeSurgery(p, t0) && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))) ? Number(p.amount) || 0 : 0), 0);
}
/* what of that healing is not paid yet. got: the money received for the surgery part; done / next: the plan's work due now and at the next session. The money of the plan (received
   before the surgery; 70% or more agreed in cash: agreedNow) is for its own work, done and next, and pays healing only with what is above both; what came later pays the work done, then the healing */
function openHealingOwed(b, done, next, got) {
  const h = Number(b.healOpen) || 0; if (!h) return 0;
  const plan = Math.min(got, b.agreedNow !== undefined ? b.agreedNow : Math.max(0, got - (Number(b.sinceSurgery) || 0)));
  return Math.max(0, h - Math.max(0, plan - done - next) - Math.max(0, got - plan - Math.max(0, done - plan)));
}
/* «سایر خدمات» of the sessions of a surgery not finished yet are owed now; after the finish they are in the surgery difference */
function addOpenOtherServices(r, sg) {
  let open = 0; try { open = sumPendingOtherServices(sg); } catch (e) { }
  if (!(open > 0) || r.lost) return;
  r.total += open; r.rest += open; r.credit = balanceCredit(r); r.othOpen = open;
}
