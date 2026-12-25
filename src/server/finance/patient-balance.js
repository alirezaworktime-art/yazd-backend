/* the balance of a patient, the same for every place (file, debtors / creditors, gate, refund cap) */
const TREATED_QUEUES = ['surgdone', 'surgpart'];
const isTreatmentStarted = o => Number(o.surgN) > 0 || !!(o.pros && o.pros !== '' && !isNewProsthesisOnly(o.pros)) || TREATED_QUEUES.includes(o.queue || '');
/* the patient's balance from the plan row, its payments and its refunds (calculatePatientBalance); the invoices outside the plan are loaded first */
/* o._money = [payments, refunds] of a row whose money was read already with many others (loadBalanceBadges) */
async function loadPatientBalance(db, o) {
  await loadOutsidePlanTotals(db);
  const [p, r] = o._money || await db.batch([db.prepare("SELECT id, kind, amount, st, part, at, upd, note FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st FROM refunds WHERE plan=?').bind(o.id)]);
  { const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}); if (needsTotalChangeHistory(d)) o = Object.assign({}, o, { _j1ev: (await loadTotalChangeHistory(db, [o.id]))[o.id] || [] }); } /* fa1 J: an older accepted amount read from the history */
  return calculatePatientBalance(o, p.results, r.results);
}
/* debtors and creditors from the same balance */
async function listDebtorsAndCreditors(db, role) {
  await loadOutsidePlanTotals(db);
  const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans`), db.prepare(`SELECT plan, kind, amount, st FROM pays WHERE st<>'del'`), db.prepare('SELECT plan, amount, st FROM refunds')]);
  const P = {}, R = {}; pa.results.forEach(p => (P[p.plan] = P[p.plan] || []).push(p)); rf.results.forEach(x => (R[x.plan] = R[x.plan] || []).push(x));
  const debt = [], cred = [];
  { const need = pl.results.filter(o => String(o.data || '').includes('"fx4chg"') && needsTotalChangeHistory(parseJsonOr(o.data, {}) || {})); if (need.length) { const E = await loadTotalChangeHistory(db, need.map(o => o.id)); need.forEach(o => { o._j1ev = E[o.id] || []; }); } } /* fa1 J */
  for (const o of pl.results) {
    const ps = P[o.id] || [], rs = R[o.id] || []; if (!ps.length && !rs.length && !['confirmed', 'modified'].includes(o.status || '')) continue;
    const d = parseJsonOr(o.data, {}) || {}, b = calculatePatientBalance(Object.assign({}, o, { data: d, surg: parseJsonOr(o.surg, {}) || {} }), ps, rs), ph = role === 'manager' ? '' : (((d.h) || {}).phone || '');
    const started = b.paid > 0 || b.wait > 0 || b.treated;
    if (b.rest > 0 && started && b.total > 0 && !b.hold) debt.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, q: o.queue || '' });
    if (b.credit > 0 || b.creditW > 0) cred.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, credit: b.credit, creditW: b.creditW, rfOpen: b.rfOpen, q: o.queue || '' });
  }
  debt.sort((x, y) => y.rest - x.rest); cred.sort((x, y) => y.credit + y.creditW - x.credit - x.creditW);
  return { debt, cred };
}

const isNewProsthesisOnly = pros => { const p = parseJsonOr(pros, null); return !!(p && p.pOnly && p.stage === 'impr' && (p.log || []).length <= 1); };

/* ---- M4: invoices for services outside the plan (category «سایر» and parts sold) are owed in the patient's file too ----
   OUTSIDE_PLAN_TOTALS = { plans: plan → amount, ofSession(plan, k): what of it is on the lines of the prosthesis session k, forms: plan → { session → amount } }; forms: listSessionsBilledByForm */
let OUTSIDE_PLAN_TOTALS = null, OUTSIDE_PLAN_LOADED_AT = 0;
async function loadOutsidePlanTotals(db) {
  if (OUTSIDE_PLAN_TOTALS && Date.now() - OUTSIDE_PLAN_LOADED_AT < 60000) return; const X = {}, R = {}; let forms = {}, ofSession = () => 0;
  try { await initInvoiceLinkColumns(db); const rows = (await db.prepare(`SELECT plan, lines, total, discC, discD, parts, cd, cr, by, fr, gdT, note FROM fin_inv WHERE st='ok' AND plan NOT LIKE 'x:%'`).all()).results;
    const outside = k => r => { const L = Array.isArray(r.lines) ? r.lines : parseJsonOr(r.lines, []) || [], tot = Number(r.total) || 0, oa = L.filter(l => l && l.cat === 'o' && (!k || prosthesisSessionOfWork(l.wk) === k) && !isOtherServiceLine(l) /* td2: «سایر خدمات» of a surgery session are in the surgery amount already */).reduce((s, l) => s + (Number(l.amt) || 0), 0), parts = k ? 0 : Number(r.parts) || 0;
      const cd = (parseJsonOr(r.cd, null) || {}).f ? getInvoiceCashDiscount(r) : 0; /* the discount given on the file is of the surgery only and is in surg.waived already */
      return Math.max(0, (tot > 0 ? Math.round(oa * (tot - (Number(r.discC) || 0) - (Number(r.discD) || 0) + cd) / tot) : 0) + parts); };
    for (const r of rows) { const x = signedInvoiceFigure(r, outside('')); if (x) X[r.plan] = (X[r.plan] || 0) + x; if (x || isCorrectionInvoice(r)) (R[r.plan] = R[r.plan] || []).push(r); }
    ofSession = (plan, k) => (R[plan] || []).reduce((t, r) => t + signedInvoiceFigure(r, outside(k)), 0); forms = listSessionsBilledByForm(rows); } catch (e) { }
  OUTSIDE_PLAN_TOTALS = { plans: X, ofSession, forms }; OUTSIDE_PLAN_LOADED_AT = Date.now();
}
/* the prosthesis session («P…») whose work an invoice line bills */
const prosthesisSessionOfWork = wk => (/@(P\w+)/.exec(String(wk || '')) || [])[1];
/* the prosthesis sessions a person's live form holds (billed or marked free): what all live invoices bill for each now, less the discount written on the invoice itself (the discounts of the
   plan are not of a session). A second delivery typed with a wrong amount is put right on its invoice: the file owes what the books say (sessionAmountsOwed) */
function listSessionsBilledByForm(rows) {
  const F = {}, key = prosthesisSessionOfWork, list = v => Array.isArray(v) ? v : parseJsonOr(v, []) || [];
  for (const r of rows) if (r.by !== 'خودکار' && !isCorrectionInvoice(r)) for (const z of list(r.lines).concat(list(r.fr))) { const k = key(z && z.wk); if (k) (F[r.plan] = F[r.plan] || {})[k] = 0; }
  const billed = k => v => { const tot = Number(v.total) || 0, own = (Number(v.discC) || 0) + (Number(v.discD) || 0) - (getInvoiceGlobalDiscount(v) || 0) - getInvoiceCashDiscount(v);
    const a = list(v.lines).reduce((t, l) => t + (l && key(l.wk) === k ? Number(l.amt) || 0 : 0), 0); return tot > 0 && own > 0 ? Math.round(a * (tot - own) / tot) : a; };
  for (const r of rows) for (const k of Object.keys(F[r.plan] || {})) F[r.plan][k] += signedInvoiceFigure(r, billed(k));
  return F;
}
/* the patient's balance from the plan row, its payments and its refunds */
function calculatePatientBalance(o, pays, rfs) {
  const r = planBalance(o, pays, rfs);
  addOutsidePlanInvoices(r, o);
  addOwedSessionAmounts(r, o);
  const sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {});
  subtractReturnedHealing(r, sg);
  addOpenOtherServices(r, sg);
  let second = null; if (r.sesOwed) { second = paidForSecondDeliveries(o, r, pays, calculateAgreedCashAfterSurgery(o, r, pays) !== null); r.sesPaid = second.all; r.sesPaidS = second.s; }
  /* the payment gate: the money of a second delivery did not pay the services outside the plan */
  if (second && r.xtraPaid) { const back = Math.max(0, second.cash - r.paid); r.xtraPaid -= back; r.paid += back; r.rest -= back; }
  const ahead = prosthesisPaidAsSurgery(o, r, pays, second); if (ahead) { r.prosAhead = ahead.all; r.prosAheadLate = ahead.late; }
  const cash = calculateAgreedCashAfterSurgery(o, r, pays, second); if (cash !== null) { r.agreedNow = cash.due; r.diffPays = cash.diffPays; }
  r.creditW = r.hold || r.lost ? 0 : Math.max(0, -r.rest - r.rfOpen - r.credit);
  return r;
}
/* owner, 2026-12-24: money above the cost is the patient's credit, with cheques in the plan too. credit = the part that is there in received money (refunds and
   transfers take from it); creditW = the part that stands on cheques still waiting: shown as credit everywhere, given back or moved once they are cashed */
const waitingCreditNote = b => 'بستانکاری ' + formatPersianNumber(b.credit + b.creditW) + ' تومانی این بیمار' + (b.credit > 0 ? ' فعلاً تا ' + formatPersianNumber(b.credit) + ' تومان قابل استرداد یا انتقال است؛ بقیه' : '') + ' بعد از وصول چک‌های در راه قابل استرداد یا انتقال می‌شود.';
/* nine1 (owner, 2026-12-24): what the surgery part and the prosthesis part cost now. The surgery page counts the crowns of the work done in the surgery cost (sg.prs), so a surgery
   difference (sg.diff) can hold a change of the prosthesis: that change (dP) belongs to the prosthesis part. S0 / P0 = the parts of the plan (P0 null: a plan without
   parts); r = the balance. Forgiven money is of the surgery work first. The typed amount of a second delivery (r.sesOwed) is of the prosthesis part. S + P is always the plan with its difference (and that amount): only the split is told here, no total changes */
function calculatePartCosts(o, r) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), T = Math.max(0, Number(o.total) || 0);
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0, S0 = pt ? (pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : pS) : T, P0 = pt && pS + pP > 0 ? Math.max(0, T - S0) : null;
  const diff = Number(r.diff) || 0, prs = Number(sg.prs), waived = Number(r.waived) || 0; let dP = 0;
  if (P0 !== null && diff && !sg.arc && sg.prs != null && Number.isFinite(prs)) { dP = Math.round(prs - P0); if ((Number(sg.actual) || 0) - (Number(sg.planned) || 0) !== diff) dP = diff > 0 ? Math.min(diff, Math.max(0, dP)) : 0; /* going on again after its end: the difference is of the end before */ }
  const free = waived - (Number((sg.m52d || {}).amt) || 0), wP = Math.min(Math.max(0, dP), Math.max(0, free - Math.max(0, diff - dP)));
  return { S0, P0: P0 || 0, dP: dP - wP, S: Math.max(0, S0 + diff - dP - (waived - wP) - (Number(r.hlBack) || 0)), P: Math.max(0, (P0 || 0) + dP - wP) + (Number(r.sesOwed) || 0) };
}
/* what of the typed second deliveries is not paid yet (paidForSecondDeliveries) */
const unpaidSecondDeliveries = b => Math.max(0, (Number(b.sesOwed) || 0) - (Number(b.sesPaid) || 0));
/* the cost of the prosthesis part that its money is for: a second delivery not paid yet is asked for by its own name, money that is there already is not kept for it */
const prosthesisPartToFill = (C, b) => C.P - unpaidSecondDeliveries(b);
const balanceCredit = r => r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen);
/* the time the first session of the surgery was recorded (a paper course is not the surgery of the plan), '' before it */
function firstSurgeryTime(sg) { const s = !sg.arc && (Array.isArray(sg.sessions) ? sg.sessions : []).find(x => x && !x.arc); return s ? String(s.savedAt || s.at || '') : ''; } /* savedAt: the clock of the server, like the time of a payment */
/* money recorded for the surgery part (or without a part) that paid the prosthesis part of the plan ahead: { all, late } or null. What came before the surgery is of the plan as it was
   then: its surgery part first, then its prosthesis part; only what is above both is for a later difference. late: the same for a file paid in full after the surgery and before its cost
   changed (a correction): what is above the surgery part and the difference settled by then. Any other money after the surgery is for the surgery part with its difference first.
   second: what paid a typed second delivery (paidForSecondDeliveries) is not money of the plan */
function prosthesisPaidAsSurgery(o, r, pays, second) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg); if (!t0 && !(r.diff > 0)) return null;
  const C = calculatePartCosts(o, r), room = C.P0 - ((Number(r.gotP) || 0) - (second ? second.all - second.s : 0)); if (!(room > 0)) return null;
  const arc = paperCourseMoney(d, r), P = (pays || []).filter(p => p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))), sum = f => P.reduce((s, p) => s + (f(p) ? (Number(p.amount) || 0) - ((second && second.of.get(p)) || 0) : 0), 0) - arc, fit = v => Math.max(0, Math.min(room, v));
  const early = t0 ? fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t0)) - C.S0) : 0; let all = early;
  const t1 = !t0 ? '~' /* a difference without the time of a session: as if all came before it */ : sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '';
  if (t1 > t0 && sum(p => isBeforeSurgery(p, t1)) >= C.S0 + C.P0) all = Math.max(early, fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t1)) - C.S0 - surgeryDifferenceBefore(sg, r, C, t1)));
  return all > 0 ? { all, late: all - early } : null;
}
/* the surgery difference that was settled before the cost of the surgery last changed (t1) */
function surgeryDifferenceBefore(sg, r, C, t1) {
  const settled = Number(sg.settledDiff) || 0, sp = sg.settlePaid, sw = sg.settledWas, was = firstSurgeryTime(sg) && sg.settledAt && String(sg.settledAt) < t1 ? settled : sp && sp.n === sg.settleN ? Number(sp.was) || 0 : sw && sw.n === sg.settleN ? Number(sw.was) || 0 : Number(sg.settleN) > 1 ? settled : 0;
  const free = Math.max(0, (Number(r.waived) || 0) - (Number((sg.m52d || {}).amt) || 0)); /* forgiven money was not paid */
  return Math.max(0, Math.min(was, r.diff - C.dP) - free);
}
/* the payments of a paper file that were for its old course */
const paperCourseMoney = (d, b) => d.arc && d.fx4c && d.arc.vt != null ? Math.min(Number(b.arcOk) || 0, Number(d.arc.vt) || 0) : 0;
/* refunds (rf) taken off the money of the parts X = { s, p }: first off the part that was paid above its cost (fill: of the prosthesis part), then off what was paid for the surgery above the plan (given back
   before the surgery cost more), then off the prosthesis part (the surgery part is paid first); what paid a second delivery (keep) is the last to go. Returns what is left of them */
function takeRefundsOffParts(X, rf, C, b, fill, keep) {
  let left = rf; const off = (k, m) => { const v = Math.min(left, Math.max(0, X[k]), Math.max(0, m)); X[k] -= v; left -= v; };
  off('s', X.s - C.S - (Number(b.othOpen) || 0)); off('p', X.p - fill); off('s', X.s - Math.min(C.S0, C.S)); off('p', X.p - keep); off('s', left); off('p', left); return left;
}
/* the money received by part { s, p } (cheques in hand too; prosthesisPaidAsSurgery and what paid a typed second delivery are of p). Of a paper file, what was for its old course is taken off; then the refunds (takeRefundsOffParts) */
function splitReceivedByPart(o, b) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), C = calculatePartCosts(o, b), rf = Number(b.rfPaid) || 0, arc = paperCourseMoney(d, b);
  const X = { p: Number(b.gotP) || 0 }; X.s = (Number(b.paid) || 0) + (Number(b.wait) || 0) + rf - arc - X.p; if (X.s < 0) { X.p += X.s; X.s = 0; }
  { const v = Math.min(X.s, (Number(b.prosAhead) || 0) + (Number(b.sesPaidS) || 0)); X.s -= v; X.p += v; }
  takeRefundsOffParts(X, rf, C, b, prosthesisPartToFill(C, b), Number(b.sesPaid) || 0);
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
   What paid a typed second delivery (second: paidForSecondDeliveries) is neither.
   { due, diffPays: the payments of the sheet that are for x } */
function calculateAgreedCashAfterSurgery(o, b, pays, second) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg); if (!t0) return null;
  const C = calculatePartCosts(o, b), mine = (pays || []).filter(p => p.part !== 'p' && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))).map(p => ({ a: (Number(p.amount) || 0) - ((second && second.of.get(p)) || 0), p }));
  /* a plan cheque cashed only after the surgery was in hand on that day like one still waiting */
  const cashedLater = mine.reduce((s, v) => s + (v.p.kind === 'chq' && v.p.st === 'ok' && isBeforeSurgery(v.p, t0) && String(v.p.upd || '') >= t0 ? v.a : 0), 0);
  const cash = getSurgeryCashAgreed(d, C.S0, Math.max(0, Number(o.total) || 0), Object.assign({}, b, { waitB: b.waitB + cashedLater })); if (cash === null) return null;
  /* refunds, transfers to another file and the money of a paper course are taken off what was received before the surgery first */
  let pre = 0, off = mine.reduce((s, v) => s + Math.max(0, v.a), 0) - splitReceivedByPart(o, b).s - (Number(b.prosAheadLate) || 0) /* received after the surgery: judged below, not taken off what came before it */; const days = {}, own = [], closed = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), diffPays = [];
  for (const v of mine) { if (!(v.a > 0)) continue; const id = String(v.p.id || ''); if (isBeforeSurgery(v.p, t0)) pre += v.a; else if (id.startsWith('st-') || closed.has(id)) { own.push(v); if (closed.has(id)) diffPays.push(id); } else (days[tehranDay(v.p.at)] ||= []).push(v); }
  const cut = Math.min(Math.max(0, off), pre); pre -= cut; off = Math.max(0, off - cut);
  const base = Math.min(C.S0, Math.max(cash, pre)); let r = Math.max(0, Math.min(C.S0, C.S) - base), x = Math.max(0, C.S - r - pre); const rest = r;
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
function receivedForSurgeryPart(o, b) { const X = splitReceivedByPart(o, b); return X.s + Math.max(0, X.p - prosthesisPartToFill(calculatePartCosts(o, b), b)); }
/* of the money received for the file (got), what counts for the surgery cost once the surgery has begun: the surgery part of the plan is paid by all of it first, as always; the more the
   surgery cost is not paid by the money of the prosthesis part, nor any of it by what paid a second delivery. The header, the badge, the discharge and the settlement of the difference count alike */
function receivedForSurgeryCost(o, b, got) { if (!b.treated) return got; const plan = got - (Number(b.sesPaid) || 0); return Math.min(plan, Math.max(Math.min(plan, calculatePartCosts(o, b).S0), receivedForSurgeryPart(o, b))); }
/* what is still owed of the surgery part by the money of each part: prosthesis money pays it only with what is above the prosthesis part */
function surgeryPartOwedByPart(o, b) { return Math.max(0, calculatePartCosts(o, b).S + (Number(b.othOpen) || 0) - receivedForSurgeryPart(o, b)); }
/* the plan, the surgery cost difference, the payments and the refunds */
function planBalance(o, pays, rfs) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), tr = isTreatmentStarted(o);
  let T = d.fx4chg && d.ctot != null ? resolveAcceptedTotal(d, o._j1ev) : Number(o.total) || 0; /* fx5: a change not yet accepted is not owed (fa1 J: an accepted amount older than reception's change of the total is read from the parts or, o._j1ev, the history) */
  if (d.arc && d.fx4c && d.arc.vt != null) T += Number(d.arc.vt) || 0; /* a new plan confirmed on a paper file: the paper visits stay owed too */
  const besideParts = T - (Number(o.total) || 0), diff = Number(sg.diff) || 0, waived = Number(sg.waived) || 0;
  let total = T + diff - waived;
  const lost = !tr && o.queue === 'lost', hold = !tr && !lost && !['confirmed', 'modified'].includes(o.status || ''); /* hold: not agreed yet, what was paid is a deposit */
  if (lost) total = 0;
  let ok = 0, wait = 0, bounce = 0, arcOk = 0, gotP = 0, waitB = 0; const t0 = firstSurgeryTime(sg);
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (p.st === 'ok') { ok += a; if (p.kind === 'arc') arcOk += a; } else if (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')) { wait += a; if (!t0 || (p.part !== 'p' && isBeforeSurgery(p, t0))) waitB += a; } /* tr: a part of a cheque in hand moved by a joint re-split */ else if (p.st === 'bounce') bounce += a; if (p.part === 'p' && (p.st === 'ok' || p.st === 'wait')) gotP += a; }
  let rfPaid = 0, rfOpen = 0; for (const r of rfs || []) { const a = Number(r.amount) || 0; if (r.st === 'paid') rfPaid += a; else if (r.st === 'open') rfOpen += a; }
  const paid = ok - rfPaid, rest = total - paid - wait;
  return { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk, besideParts /* owed, but of neither part of the plan (calculatePartCosts) */, gotP /* received for the prosthesis part */, waitB /* cheques in hand; once the surgery has begun only those of the surgery part that were in hand before it */ };
}
/* the invoices outside the plan (OUTSIDE_PLAN_TOTALS) are owed too. A line of a second delivery that is on a service of «سایر» is owed as that second delivery (addOwedSessionAmounts), not here too */
function addOutsidePlanInvoices(r, o) {
  let x = (OUTSIDE_PLAN_TOTALS && OUTSIDE_PLAN_TOTALS.plans[o.id]) || 0; if (!x) return;
  for (const s of listOwedSecondDeliveries(o)) x -= OUTSIDE_PLAN_TOTALS.ofSession(o.id, s.key); if (!x) return;
  if (o._fx7gate && o._fx7gate !== 'deliv') { const used = Math.min(Math.max(0, r.paid), x); r.xtra = x; r.xtraPaid = used; r.paid -= used; r.rest = r.total - r.paid - r.wait; return; } /* the plan's payment gate does not count money paid for other services */
  r.total += x; r.rest = r.total - r.paid - r.wait; r.credit = balanceCredit(r); r.xtra = x;
}
/* the second deliveries of the final crown whose typed amount is owed in the file (sessionAmountOwedInFile), { at, a, key: the session in the works of the invoices } */
function listOwedSecondDeliveries(o) {
  const pr = (typeof o.pros === 'string' ? parseJsonOr(o.pros, null) : o.pros) || {};
  return (Array.isArray(pr.sess) ? pr.sess : []).map(s => ({ at: String((s && s.at) || ''), a: sessionAmountOwedInFile(s), key: s ? 'P' + hashText(s.at || s.dk || '') : '' })).filter(x => x.a > 0);
}
/* what each of them owes, { at, a }: its typed amount, or what the invoices bill for it once a person's form holds it */
function sessionAmountsOwed(o) {
  const F = (OUTSIDE_PLAN_TOTALS && OUTSIDE_PLAN_TOTALS.forms[o.id]) || {};
  return listOwedSecondDeliveries(o).map(s => ({ at: s.at, a: F[s.key] === undefined ? s.a : Math.max(0, F[s.key]) })).filter(x => x.a > 0);
}
/* the amount of a second delivery of the final crown (sessionAmountsOwed: only a session recorded with the mark) is owed like an invoice
   outside the plan. The plan's payment gate does not ask for it: there only the prosthesis part knows it (calculatePartCosts), the total stays the plan's */
function addOwedSessionAmounts(r, o) {
  const x = sessionAmountsOwed(o).reduce((t, s) => t + s.a, 0); if (!x) return; r.sesOwed = x;
  if (o._fx7gate && o._fx7gate !== 'deliv') return;
  r.total += x; r.rest = r.total - r.paid - r.wait; r.credit = balanceCredit(r);
}
/* of the money received (cheques in hand too), what paid the typed second deliveries: { all, s: of it registered for the surgery part, of: payment → its amount }. A second delivery is owed the
   day it is recorded: it is paid by what comes from then on, after what the plan owes at that time and before what waits (the next surgery session, the prosthesis part), and by money above the
   whole plan and what the file owes beside it (open.other: the rest of a paper course, an accepted total that is higher than the plan as it is written now — r.besideParts —, services outside the plan). What the patient had paid ahead for the prosthesis stays for the prosthesis. The surgery cost that rises after a payment (surgeryCostChangedAt) does not take that payment back.
   Money of the prosthesis part does not stand for a surgery that costs more, nor — 70% or more agreed in cash — for the surgery part (receivedForSurgeryCost, receivedForSurgeryPart) */
function paidForSecondDeliveries(o, r, pays, agreedInCash) {
  const read = (v, z) => (typeof v === 'string' ? parseJsonOr(v, {}) : v) || z, d = read(o.data, {}), sg = read(o.surg, {}), C = calculatePartCosts(o, r), S = C.S + (Number(r.othOpen) || 0), done = surgeryDoneCost(o, C.S);
  const now = done === null ? S : Math.min(S, done), more = Math.max(0, now - C.S0), t1 = more > 0 && firstSurgeryTime(sg) && sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '', more0 = t1 ? Math.min(more, surgeryDifferenceBefore(sg, r, C, t1)) : more;
  /* the services outside the plan are paid first, by the cash that was there before the second delivery; the rest of them waits */
  const SD = sessionAmountsOwed(o), arc = paperCourseMoney(d, r), got = r.paid + (r.xtraPaid || 0), x = Number(r.xtra) || 0, t2 = SD.reduce((t, s) => s.at < t ? s.at : t, '~');
  const xPaid = Math.min(x, Math.max(0, got - arc - (pays || []).reduce((t, p) => t + (p.st === 'ok' && String(p.at || '') >= t2 ? Math.max(0, Number(p.amount) || 0) : 0), 0)));
  /* a correction that moved cost from the prosthesis part to the surgery part: until then that cost was of the prosthesis part */
  const moved = Math.min(more - more0, Math.max(0, -C.dP)), open = { base: Math.min(now, C.S0), more: more0, ses: 0, next: S - now, pros: C.P - r.sesOwed + moved, other: Math.max(0, r.besideParts - arc) + x - xPaid }, paid = { all: 0, s: 0, cash: 0, of: new Map() };
  const P = (pays || []).filter(p => Number(p.amount) > 0 && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))).map(p => ({ at: String(p.at || ''), a: Number(p.amount), p: p.part === 'p', row: p }));
  const T = SD.map(x => ({ at: x.at, k: 'ses', a: x.a })).concat(more > more0 ? [{ at: t1, k: 'more', a: more - more0 }] : [], P).sort((x, y) => x.at < y.at ? -1 : x.at > y.at ? 1 : (x.row ? 1 : 0) - (y.row ? 1 : 0));
  const pay = (v, m) => { for (const k of !v.p ? ['base', 'more', 'ses', 'next', 'pros', 'other'] : agreedInCash ? ['ses', 'pros', 'base', 'more', 'next', 'other'] : ['base', 'ses', 'next', 'pros', 'more', 'other']) { const c = Math.min(m, open[k]); open[k] -= c; m -= c;
    if (k === 'ses' && c > 0) { paid.all += c; if (!v.p) paid.s += c; if (v.row.st === 'ok') paid.cash += c; paid.of.set(v.row, (paid.of.get(v.row) || 0) + c); } } return m; };
  /* transfers, a paper course and services outside the plan are taken off what came first; refunds off the money of each part, as in splitReceivedByPart, that was there before the second delivery */
  const cut = new Map(), take = (L, m) => { for (const v of L) { const c = Math.min(Math.max(0, m), v.a - (cut.get(v) || 0)); cut.set(v, (cut.get(v) || 0) + c); m -= c; } return m; };
  const inTime = P.slice().sort((v, w) => v.at < w.at ? -1 : v.at > w.at ? 1 : 0), had = [false, true].map(p => inTime.filter(v => v.p === p && v.at < t2)) /* the surgery part, the prosthesis part */, rf = Number(r.rfPaid) || 0;
  take(inTime, P.reduce((t, v) => t + v.a, 0) - rf - (got + r.wait - arc - xPaid));
  const [s, p] = had.map(L => L.reduce((t, v) => t + v.a - cut.get(v), 0)), X = { s, p }, late = takeRefundsOffParts(X, rf, C, r, C.P - r.sesOwed, 0);
  take(had[0], s - X.s); take(had[1], p - X.p); take(inTime, late); let above = [];
  for (const x of T) {
    if (!x.row) { let a = x.a; if (x.k === 'more') { const c = Math.min(open.pros, moved); open.pros -= c; a -= moved - c; } open[x.k] += a; above = above.map(y => ({ v: y.v, m: pay(y.v, y.m) })); continue; }
    above.push({ v: x, m: pay(x, x.a - cut.get(x)) });
  }
  return paid;
}
/* healing abutments the patient gave back (sg.hlBack) are not owed */
function subtractReturnedHealing(r, sg) {
  const back = Math.max(0, Number(sg.hlBack) || 0); if (!back || r.lost) return;
  r.total -= back; r.rest -= back; r.credit = balanceCredit(r); r.hlBack = back;
}
/* «سایر خدمات» of the sessions of a surgery not finished yet are owed now; after the finish they are in the surgery difference */
function addOpenOtherServices(r, sg) {
  let open = 0; try { open = sumPendingOtherServices(sg); } catch (e) { }
  if (!(open > 0) || r.lost) return;
  r.total += open; r.rest += open; r.credit = balanceCredit(r); r.othOpen = open;
}
