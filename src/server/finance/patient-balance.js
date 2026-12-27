/* the balance of a patient, the same for every place (file, debtors / creditors, gate, refund cap) */
const TREATED_QUEUES = ['surgdone', 'surgpart'];
const isTreatmentStarted = o => Number(o.surgN) > 0 || !!(o.pros && o.pros !== '' && !isNewProsthesisOnly(o.pros)) || TREATED_QUEUES.includes(o.queue || '');
/* the patient's balance from the plan row, its payments and its refunds (calculatePatientBalance); the invoices outside the plan are loaded first */
/* o._money = [payments, refunds] of a row whose money was read already with many others (loadBalanceBadges) */
async function loadPatientBalance(db, o) {
  await loadOutsidePlanTotals(db);
  const [p, r] = o._money || await db.batch([db.prepare("SELECT id, kind, amount, st, part, at, upd, note, pc FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st, at, paidAt, pc FROM refunds WHERE plan=?').bind(o.id)]);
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
    const started = b.paid > 0 || b.wait > 0 || b.treated, below = b.paid < 0; /* received money below zero: paid back or moved to another file, then the payment bounced */
    if (b.rest > 0 && (started && b.total > 0 || below) && !b.hold) debt.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, q: o.queue || '' });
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
/* the prosthesis sessions a person's live form holds (billed or marked free): what all live invoices bill for each now (no discount is of a second delivery: findSecondDeliveryDiscountError).
   A second delivery typed with a wrong amount is put right on its invoice: the file owes what the books say (sessionAmountsOwed) */
function listSessionsBilledByForm(rows) {
  const F = {}, key = prosthesisSessionOfWork, list = v => Array.isArray(v) ? v : parseJsonOr(v, []) || [];
  for (const r of rows) if (r.by !== 'خودکار' && !isCorrectionInvoice(r)) for (const z of list(r.lines).concat(list(r.fr))) { const k = key(z && z.wk); if (k) (F[r.plan] = F[r.plan] || {})[k] = 0; }
  const billed = k => v => list(v.lines).reduce((t, l) => t + (l && key(l.wk) === k ? Number(l.amt) || 0 : 0), 0);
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
  addOpenHealing(o, r, sg);
  let second = null; if (r.sesOwed) { second = paidForSecondDeliveries(o, r, pays, rfs, calculateAgreedCashAfterSurgery(o, r, pays) !== null); r.sesPaid = second.all; r.sesPaidS = second.s; }
  /* the payment gate: the money of a second delivery did not pay the services outside the plan */
  if (second && r.xtraPaid) { const back = Math.max(0, second.cash - r.paid); r.xtraPaid -= back; r.paid += back; r.rest -= back; }
  if (r.healOpen) r.sinceSurgery = receivedSinceSurgery(o, r, sg, pays, second);
  const ahead = prosthesisPaidAsSurgery(o, r, pays, second); if (ahead) { r.prosAhead = ahead.all; r.prosAheadLate = ahead.late; }
  const held = moneyHeldAfterGivingBack(o, r, pays, rfs, second); if (held) r.held = held;
  const cash = calculateAgreedCashAfterSurgery(o, r, pays, second); if (cash !== null) { r.agreedNow = cash.due; r.diffPays = cash.diffPays; }
  r.creditW = r.hold || r.lost ? 0 : Math.max(0, -r.rest - r.rfOpen - r.credit);
  return r;
}
/* owner, 2026-12-24: money above the cost is the patient's credit, with cheques in the plan too. credit = the part that is there in received money (refunds and
   transfers take from it); creditW = the part that stands on cheques still waiting: shown as credit everywhere, given back or moved once they are cashed */
const waitingCreditNote = b => 'بستانکاری ' + formatPersianNumber(b.credit + b.creditW) + ' تومانی این بیمار' + (b.credit > 0 ? ' فعلاً تا ' + formatPersianNumber(b.credit) + ' تومان قابل استرداد یا انتقال است؛ بقیه' : '') + ' بعد از وصول چک‌های در راه قابل استرداد یا انتقال می‌شود.';
/* a patient sent to surgery again: until this surgery ends the difference (sg.diff) is of the end before, and so are the crowns in it (sg.endPrs, kept by toSurgery) */
const endCrownsKept = sg => !sg.finished && sg.endPrs != null;
const crownsInDifference = sg => endCrownsKept(sg) ? sg.endPrs : sg.prs;
/* the recorded cost of the surgery above (or below) the plan it was counted with, or the plan total given; the other services and the healing of a session not ended yet are beside it
   (addOpenOtherServices, addOpenHealing) */
const surgeryWorkDifference = (d, sg, total = sg.planned) => (Number(sg.actual) || 0) - (Number(total) || 0) - (sg.finished ? 0 : sumPendingOtherServices(sg) + sumPendingHealing(d, sg));
/* the surgery difference the file owes now, T = the plan total it owes. A surgery that goes on after an earlier end costs the work recorded, more or less than at that end (a further session that
   does not end the surgery, a correction), as its invoices and the ledger have it: it does not wait for the next end. Never less than the difference of that end where the recorded work alone does
   not tell the cost: the plan was agreed again since, that agreement took the difference in (clearSurgeryDifference: the whole plan until the work is above it), or money was forgiven (it follows
   the cost at the next end only: fitForgivenToCost). Nothing recorded since that end or that agreement, and the old course of a paper file: the stored difference */
function surgeryDifferenceNow(d, sg, T) {
  const diff = Number(sg.diff) || 0; if (sg.finished || !sg.finishedAt || sg.actual == null || isPaperCourseEnd(d, sg)) return diff;
  const z = String((sg.fx6z || {}).at || ''), taken = z > String(sg.finishedAt), forgiven = (Number(sg.waived) || 0) - (Number((sg.m52d || {}).amt) || 0) > 0;
  if (taken ? !(sg.sessions || []).some(s => s && String(s.savedAt || s.at || '') > z) : surgeryWorkDifference(d, sg) === diff) return diff;
  const work = surgeryWorkDifference(d, sg, T); return taken || forgiven || Number(sg.planned) !== T ? Math.max(diff, work) : work;
}
/* nine1 (owner, 2026-12-24): what the surgery part and the prosthesis part cost now. The surgery page counts the crowns of the work done in the surgery cost (sg.prs), so a surgery
   difference (sg.diff) can hold a change of the prosthesis: that change (dP) belongs to the prosthesis part. S0 / P0 = the parts of the plan (P0 null: a plan without
   parts); a plan agreed again after that surgery ended: the crowns are compared with the prosthesis part it was counted with (Pc, surg.planP), unless the difference is told from the plan of now (ofT: a surgery that goes on), or a general discount given since would be taken for a change of the crowns. r = the balance. Forgiven money is of the surgery work first; wP: what of it is of the prosthesis part. The typed amount of a second delivery (r.sesOwed) is of the prosthesis part. S + P is always the plan with its difference (and that amount): only the split is told here, no total changes */
function calculatePartCosts(o, r) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), T = Math.max(0, Number(o.total) || 0);
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0, S0 = pt ? (pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : pS) : T, P0 = pt && pS + pP > 0 ? Math.max(0, T - S0) : null;
  const diff = Number(r.diff) || 0, ofT = !sg.finished && !!sg.finishedAt && diff === surgeryWorkDifference(d, sg, T), now = ofT || diff === surgeryWorkDifference(d, sg) /* else the end before (surgeryDifferenceNow) */, prs = Number(now ? sg.prs : crownsInDifference(sg)), waived = Number(r.waived) || 0, was = P0 !== null && !ofT && Math.abs((Number(sg.planned) || 0) - T) > 1 ? countedPlanKept(sg) : null, Pc = was != null ? was : P0 || 0; let dP = 0;
  if (P0 !== null && diff && !isPaperCourseEnd(d, sg) && sg.prs != null && Number.isFinite(prs)) { dP = Math.round(prs - Pc); if (!now && !endCrownsKept(sg)) dP = diff > 0 ? Math.min(diff, Math.max(0, dP)) : 0; /* going on again after its end, sent before endPrs was kept */ }
  const free = waived - (Number((sg.m52d || {}).amt) || 0), wP = Math.min(Math.max(0, dP), Math.max(0, free - Math.max(0, diff - dP)));
  return { S0, P0: P0 || 0, Pc, dP: dP - wP, wP, S: Math.max(0, S0 + diff - dP - (waived - wP) - (Number(r.hlBack) || 0) + (Number(r.healOpen) || 0)), P: Math.max(0, (P0 || 0) + dP - wP) + (Number(r.sesOwed) || 0) };
}
/* what of the typed second deliveries is not paid yet (paidForSecondDeliveries) */
const unpaidSecondDeliveries = b => Math.max(0, (Number(b.sesOwed) || 0) - (Number(b.sesPaid) || 0));
/* the cost of the prosthesis part that its money is for: a second delivery not paid yet is asked for by its own name, money that is there already is not kept for it */
const prosthesisPartToFill = (C, b) => C.P - unpaidSecondDeliveries(b);
const balanceCredit = r => r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen);
/* the sessions of the surgery of the plan. The old course of a paper file (sg.arc) is not that surgery; a new plan confirmed on such a file (fx4c) has its own, recorded on the site since that confirm (newPlanTime) */
function planSurgerySessions(d, sg) { const L = (sg && Array.isArray(sg.sessions) ? sg.sessions : []).filter(x => x && !x.arc); return !sg || !sg.arc ? L : d && d.fx4c ? L.filter(x => !(String(x.savedAt || x.at || '') < newPlanTime(d))) : []; }
/* the surgery record is of the old course of a paper file alone: its cost and crowns are of no plan */
const isPaperCourseSurgery = (d, sg) => !!(sg && sg.arc) && !planSurgerySessions(d, sg).length;
/* its end (sg.finishedAt), and the difference counted then (sg.diff), are of that old course: the surgery of the new plan has not ended yet */
const isPaperCourseEnd = (d, sg) => !!(sg && sg.arc) && !(firstSurgeryTime(d, sg) && firstSurgeryTime(d, sg) <= String(sg.finishedAt || ''));
/* the time the first session of the surgery of the plan was recorded, '' before it */
function firstSurgeryTime(d, sg) { const s = planSurgerySessions(d, sg)[0]; return s ? String(s.savedAt || s.at || '') : ''; } /* savedAt: the clock of the server, like the time of a payment */
/* money recorded for the surgery part (or without a part) that paid the prosthesis part of the plan ahead: { all, late } or null. What came before the surgery is of the plan as it was
   then: its surgery part first, then its prosthesis part; only what is above both is for a later difference. late: the same for a file paid in full after the surgery and before its cost
   changed (a correction): what is above the surgery part and the difference settled by then. Any other money after the surgery is for the surgery part with its difference first.
   second: what paid a typed second delivery (paidForSecondDeliveries) is not money of the plan */
function prosthesisPaidAsSurgery(o, r, pays, second) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(d, sg); if (!t0 && !(r.diff > 0)) return null;
  const C = calculatePartCosts(o, r), room = C.P0 - ((Number(r.gotP) || 0) - (second ? second.all - second.s : 0)); if (!(room > 0)) return null;
  const old = r.oldOf || {}, gone = paperCourseMoney(d, r) - Math.max(0, Number(r.oldSite) || 0) + (Number(r.rfOld) || 0) /* the old course of a paper file (oldOf: its share of the payments of the site), and what was given back before its new plan */, P = (pays || []).filter(p => p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))), sum = f => P.reduce((s, p) => s + (f(p) ? (Number(p.amount) || 0) - (old[p.id] || 0) - ((second && second.of.get(p)) || 0) : 0), 0) - gone, fit = v => Math.max(0, Math.min(room, v));
  const early = t0 ? fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t0)) - C.S0) : 0; let all = early;
  const t1 = !t0 ? '~' /* a difference without the time of a session: as if all came before it */ : sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '';
  if (t1 > t0 && sum(p => isBeforeSurgery(p, t1)) >= C.S0 + C.P0) all = Math.max(early, fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t1)) - C.S0 - surgeryDifferenceBefore(d, sg, r, C, t1)));
  return all > 0 ? { all, late: all - early } : null;
}
/* the surgery difference that was settled before the cost of the surgery last changed (t1) */
function surgeryDifferenceBefore(d, sg, r, C, t1) {
  const settled = Number(sg.settledDiff) || 0, sp = sg.settlePaid, sw = sg.settledWas, [was, prs] = firstSurgeryTime(d, sg) && sg.settledAt && String(sg.settledAt) < t1 ? [settled, sg.settledPrs] : sp && sp.n === sg.settleN ? [Number(sp.was) || 0, sp.prs] : sw && sw.n === sg.settleN ? [Number(sw.was) || 0, sw.prs] : [Number(sg.settleN) > 1 ? settled : 0];
  const work = was - (prs != null ? Number(prs) - C.Pc : 0); /* of what was settled by then, the surgery work: without what the crowns had changed (settledPrs; not kept with an earlier settlement: all of it) */
  const free = Math.max(0, (Number(r.waived) || 0) - (Number((sg.m52d || {}).amt) || 0)); /* forgiven money was not paid */
  return Math.max(0, Math.min(work, r.diff - C.dP) - free);
}
/* what the parts of the plan cost now, kept with money that is given back (column pc of its row in refunds or pays): a session, a correction, another discount or another plan afterwards
   does not change what that money was. A typed second delivery is not in them: its money is not of the plan and is never what is given back first. A refund is registered first and paid out later: the costs are those of the day it is paid (at), or of the netting that left it open. b = the balance
   (loadPatientBalance) */
const partCostsForRefund = (o, b, at) => { const C = calculatePartCosts(o, b); return JSON.stringify({ S: C.S + (Number(b.othOpen) || 0), P: C.P - (Number(b.sesOwed) || 0), S0: C.S0, ...(at ? { at } : {}) }); };
/* the same for money given back before pc was kept, as far as the file still tells it, at the time t it was paid out: before the surgery the plan's own parts, after it without what the
   corrections, the forgiven amounts, the cash discount and the returned healings changed since; with a session recorded after the refund the cost is taken as the plan's */
function partCostsAt(o, r, sg, t, t0) {
  const L = x => (Array.isArray(x) ? x : []).filter(Boolean), sum = (l, f) => l.reduce((s, x) => s + (Number(f(x)) || 0), 0), began = !!t0 && t >= t0 && sg.finished && !L(sg.sessions).some(s => String(s.savedAt || s.at || '') > t);
  const F = L(sg.fixl).filter(f => String(f.at) > t), later = l => sum(l.filter(x => String(x.at) > t && !x.fg), x => x.a), cut = began && sg.m52d && String(sg.m52d.at || '') <= t ? sg.m52d : undefined;
  const diff = began ? r.diff - sum(F, f => f.x) : 0, prs = sg.prs == null ? undefined : Number(sg.prs) - sum(F, shareMovedByFix);
  return calculatePartCosts(Object.assign({}, o, { surg: Object.assign({}, sg, { prs, m52d: cut, actual: (Number(sg.planned) || 0) + diff }) }),
    { diff, waived: began ? Math.max(0, r.waived - later(L(sg.wvLog)) - (cut ? 0 : Number((sg.m52d || {}).amt) || 0)) : 0, hlBack: began ? Math.max(0, (Number(r.hlBack) || 0) - later(L(sg.hlLog))) : 0 });
}
/* the money of a file in the order it came or went: { t, a, p: of the prosthesis part, row } a payment (cheques in hand too), { t, back, pc } money paid back to the patient or moved to another file as his credit. The shares
   of the payments that were for the old course of a paper file (oldOf), and what paid a typed second delivery (second: paidForSecondDeliveries), are off their amounts; what went out before the
   new plan of a paper file (newPlanTime) came off the money of that time: it is no money given back of the plan */
function listMoneyEvents(o, r, pays, rfs, second) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), np = newPlanTime(d), old = r.oldOf || {}, E = [];
  for (const p of pays || []) { const a = (Number(p.amount) || 0) - (old[p.id] || 0) - ((second && second.of.get(p)) || 0); if (p.st !== 'ok' && !(p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))) continue; E.push({ t: String(p.at || ''), a, p: p.part === 'p', back: a < 0 && /^cm-/.test(String(p.id || '')) && !(String(p.at || '') < np) ? -a : 0, pc: p.pc, row: p }); }
  for (const x of rfs || []) if (x.st === 'paid' && Number(x.amount) > 0) E.push(x.paidAt && String(x.paidAt) < np ? { t: String(x.paidAt), a: -Number(x.amount) } : { t: String((parseJsonOr(x.pc, null) || {}).at || (!x.pc && x.paidAt) || x.at || ''), back: Number(x.amount), pc: x.pc });
  return E;
}
/* the money of each part that is still here { s, p } when some was given back (events E: listMoneyEvents), s = the surgery money there from the start. Money goes back off what the parts
   cost at that time (partCostsForRefund, partCostsAt): first what was paid for the surgery above its cost (it paid the prosthesis part only with what is above the plan's surgery part too: a file
   with its surgery part alone paid has no prosthesis money, and what is left counts for the surgery when it costs more again), then what was paid for the prosthesis above its cost — a crown that was refunded is prosthesis
   money and waits for the prosthesis when it is in the file again — and only then the money of the plan itself, the prosthesis part first. less: of the surgery money given back,
   what was above the surgery cost of that time (when the surgery costs more afterwards it is owed again). More given back than there was: p is below 0 */
function moneyLeftByPart(o, r, E, s) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(d, sg), C = calculatePartCosts(o, r); let p = 0, less = 0, begun = false;
  const spill = c => { const v = Math.max(0, Math.min(s - c.S, c.P - p)); s -= v; p += v; }; /* recorded for the surgery part, above it: it paid the prosthesis part */
  for (const x of E.slice().sort((x, y) => x.t < y.t ? -1 : x.t > y.t ? 1 : (x.back ? 1 : 0) - (y.back ? 1 : 0))) {
    if (!begun && t0 && x.t >= t0) { begun = true; spill({ S: C.S0, P: C.P0 }); }
    if (!x.back) { if (x.p) p += x.a; else s += x.a; continue; }
    const pc = parseJsonOr(x.pc, null), c = pc || partCostsAt(o, r, sg, x.t, t0), oth = pc ? 0 : (Number(r.othOpen) || 0) + (Number(r.healOpen) || 0); spill({ S: Math.max(c.S, Number(c.S0) || 0), P: c.P }); let left = x.back; const off = m => { const v = Math.min(left, Math.max(0, m)); left -= v; return v; };
    { const v = off(s - c.S - oth); s -= v; less += v; } p -= off(p - c.P); p -= off(p); s -= left;
  }
  if (!begun) spill({ S: C.S0, P: C.P0 }); { const v = Math.max(0, Math.min(Number(r.prosAheadLate) || 0, s - C.S0, C.P0 - p)); s -= v; p += v; }
  return s < 0 ? { s: 0, p: p + s, less } : { s, p, less };
}
/* the money of each part that is still here { s, p, less } (moneyLeftByPart), with what paid a typed second delivery in p; null when none was given back. The money of the old course of a paper file is of no part */
function moneyHeldAfterGivingBack(o, r, pays, rfs, second) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), E = listMoneyEvents(o, r, pays, rfs, second); if (!E.some(x => x.back)) return null;
  const X = moneyLeftByPart(o, r, E, Math.max(0, Number(r.oldSite) || 0) - paperCourseMoney(d, r) /* the rows of the form that paid the old course; the shares of the other payments (oldOf) are off their amounts */ - (Number(r.xtraPaid) || 0) /* the payment gate: what paid the services outside the plan */);
  if (second) X.p += second.all; return X;
}
/* the time the new plan of a paper file was confirmed (arc.np); '' = none, or a plan confirmed before that was kept */
const newPlanTime = d => (d.fx4c && d.arc && d.arc.vt != null && d.arc.np) || '';
/* the money of a paper file that was for its old course: its earlier payments, and what the site had received for it when a new plan was confirmed (b.oldSite, splitMoneyBeforeNewPlan) */
const paperCourseMoney = (d, b) => d.arc && d.fx4c && d.arc.vt != null ? Math.min((Number(b.arcOk) || 0) + (Number(b.oldSite) || 0), Number(d.arc.vt) || 0) : 0;
/* received with «بیعانه» written on it: also what the settlement sheet of the consultant or of reception takes, whatever the patient pays with it. On a paper file it pays the old course first; only what is above that is a deposit */
const isNotedDeposit = p => /^dep-/.test(String(p.id || '')) || String(p.note || '').includes('بیعانه');
/* the money of a paper file at the time `at` its new plan was confirmed. What the site had received before was for the paper course, up to what that course (d.arc.vt) was owed;
   but the deposit of the consultation (isConsultationDepositRow: recorded by the confirm of a plan, by its correction or by the answer to its question) is the plan's: its time (when the page took it) can be before the confirm reached the server. So is a payment entered on a later day with the day of the confirm (stored at noon).
   An earlier payment that the statement of the paper file counted (arc.se) stays the course's, whatever its day is corrected to.
   What was given back or moved to another file by then came off what was above the paper course first, then off the deposit of the consultation, then off the course.
   arcs: the rows of the form; pre: the other money but the deposit of the consultation; deposit: what is left of that deposit, and what a payment noted «بیعانه» holds above the paper course; course: the part of pre that paid the paper course; of: { payment id: its amount in course },
   the oldest first; out: given back or moved away since. Counted from the payments every time, so a payment, a refund or a transfer changed or undone later is followed */
function splitMoneyBeforeNewPlan(o, d, pays, rfs, at) {
  const entry = getPaperEntryDay(o, d), noon = tehranDay(at) + 'T08:30:00.000Z', counted = d.arc.se || [], before = t => !!t && String(t) < at, L = [], of = {}; let arcs = 0, paid = 0, dep = 0, noted = 0, back = 0, out = 0;
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (!(p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))) continue;
    if (p.kind === 'arc') arcs += a; else if (a < 0) { if (before(p.at)) back -= a; else out -= a; } else if (counted.includes(p.id) || (before(p.at) && p.at !== noon)) { const site = tehranDay(p.at) >= entry && !counted.includes(p.id); if (site && isConsultationDepositRow(o.id, p.id)) dep += a; else { paid += a; if (site && isNotedDeposit(p)) noted += a; L.push(p); } } }
  for (const r of rfs || []) { if (r.st !== 'paid') continue; const a = Number(r.amount) || 0; if (before(r.paidAt)) back += a; else out += a; }
  const vt = Number(d.arc.vt) || 0, own = Math.max(0, dep - Math.max(0, back - Math.max(0, arcs + paid - vt))), pre = paid - back + dep - own, due = Math.max(0, vt - arcs), course = Math.min(pre, due), deposit = own + Math.min(noted, Math.max(0, pre - due)); let left = course;
  L.sort((x, y) => String(x.at) < String(y.at) || (x.at === y.at && String(x.id) < String(y.id)) ? -1 : 1).forEach(p => { const v = Math.min(left, Number(p.amount)); if (v > 0) of[p.id] = v; left -= v; });
  return { arcs, pre, deposit, course, of, out };
}
/* the money received by part { s, p } (cheques in hand too; prosthesisPaidAsSurgery and what paid a typed second delivery are of p). Of a paper file, what was for its old course is taken off; money given back:
   moneyHeldAfterGivingBack */
function splitReceivedByPart(o, b) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), arc = paperCourseMoney(d, b); if (b.held) return { s: b.held.s, p: b.held.p };
  const X = { p: Number(b.gotP) || 0 }; X.s = (Number(b.paid) || 0) + (Number(b.wait) || 0) - arc - X.p; if (X.s < 0) { X.p += X.s; X.s = 0; }
  { const v = Math.min(X.s, (Number(b.prosAhead) || 0) + (Number(b.sesPaidS) || 0)); X.s -= v; X.p += v; }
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
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(d, sg); if (!t0) return null;
  const C = calculatePartCosts(o, b), old = b.oldOf || {}, mine = (pays || []).filter(p => p.part !== 'p' && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))).map(p => ({ a: (Number(p.amount) || 0) - (old[p.id] || 0) - ((second && second.of.get(p)) || 0), p }));
  /* a plan cheque cashed only after the surgery was in hand on that day like one still waiting */
  const cashedLater = mine.reduce((s, v) => s + (v.p.kind === 'chq' && v.p.st === 'ok' && isBeforeSurgery(v.p, t0) && String(v.p.upd || '') >= t0 ? v.a : 0), 0);
  const cash = getSurgeryCashAgreed(d, C.S0, Math.max(0, Number(o.total) || 0), Object.assign({}, b, { waitB: b.waitB + cashedLater })); if (cash === null) return null;
  /* money of the plan that was given back and the money of a paper course are taken off what was received before the surgery first; what was given back because the surgery cost less than was
     paid (less) is no rest of the plan: it is of the difference (x) when the surgery costs more again */
  const less = b.held ? b.held.less : 0; let pre = 0, off = mine.reduce((s, v) => s + Math.max(0, v.a), 0) - splitReceivedByPart(o, b).s - less - (Number(b.prosAheadLate) || 0) /* received after the surgery: judged below, not taken off what came before it */; const days = {}, own = [], closed = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), diffPays = [];
  for (const v of mine) { if (!(v.a > 0)) continue; const id = String(v.p.id || ''); if (isBeforeSurgery(v.p, t0)) pre += v.a; else if (id.startsWith('st-') || closed.has(id)) { own.push(v); if (closed.has(id)) diffPays.push(id); } else (days[tehranDay(v.p.at)] ||= []).push(v); }
  const cut = Math.min(Math.max(0, off), pre); pre -= cut; off = Math.max(0, off - cut);
  const base = Math.min(C.S0, Math.max(cash, pre)); let r = Math.max(0, Math.min(C.S0, C.S - (Number(b.healOpen) || 0)) - base), x = Math.max(0, C.S - r - pre + less); const rest = r;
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
   surgery cost is not paid by the money of the prosthesis part, nor by what was given back because it cost less then, nor any of it by what paid a second delivery. The header, the badge, the discharge and the
   settlement of the difference count alike */
function receivedForSurgeryCost(o, b, got) { if (!b.treated) return got; const less = b.held ? b.held.less : 0, plan = got - (Number(b.sesPaid) || 0); return Math.min(plan, Math.max(Math.min(plan + less, calculatePartCosts(o, b).S0) - less, receivedForSurgeryPart(o, b))); }
/* the money received for the plan (cheques in hand too), without that of the old course of a paper file; below 0 only when more was given back than was received (a cashed cheque that bounced
   after a refund): that is owed first, not with the prosthesis part. The payment gate has taken what paid the services outside the plan off it (b.xtraPaid): that alone never makes it less than nothing */
function receivedForPlan(d, b) { const v = b.paid + b.wait - paperCourseMoney(d, b); return Math.max(v, Math.min(0, v + (Number(b.xtraPaid) || 0))); }
/* what counts for the surgery part once the surgery has begun, for the header, the badges and the list of receipts of the surgery part: a plan with 70% or more agreed in cash counts the money of the part only */
function receivedForSurgery(o, b, agreed) { const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}); return agreed ? receivedForSurgeryPart(o, b) : receivedForSurgeryCost(o, b, receivedForPlan(d, b)); }
/* what is still owed of the surgery part by the money of each part: prosthesis money pays it only with what is above the prosthesis part */
function surgeryPartOwedByPart(o, b) { return Math.max(0, calculatePartCosts(o, b).S + (Number(b.othOpen) || 0) - receivedForSurgeryPart(o, b)); }
/* the plan, the surgery cost difference, the payments and the refunds */
function planBalance(o, pays, rfs) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), tr = isTreatmentStarted(o);
  let T = d.fx4chg && d.ctot != null ? resolveAcceptedTotal(d, o._j1ev) : Number(o.total) || 0; const plan = T; /* fx5: a change not yet accepted is not owed (fa1 J: an accepted amount older than reception's change of the total is read from the parts or, o._j1ev, the history) */
  if (d.arc && d.fx4c && d.arc.vt != null) T += Number(d.arc.vt) || 0; /* a new plan confirmed on a paper file: the paper visits stay owed too */
  const besideParts = T - (Number(o.total) || 0), diff = surgeryDifferenceNow(d, sg, plan), waived = Number(sg.waived) || 0;
  let total = T + diff - waived;
  const lost = !tr && o.queue === 'lost', hold = !tr && !lost && !['confirmed', 'modified'].includes(o.status || ''); /* hold: not agreed yet, what was paid is a deposit */
  if (lost) total = 0;
  let ok = 0, wait = 0, bounce = 0, arcOk = 0, gotP = 0, waitB = 0; const t0 = firstSurgeryTime(d, sg), np = newPlanTime(d), before = np ? splitMoneyBeforeNewPlan(o, d, pays, rfs, np) : null, old = before ? before.of : {};
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (p.st === 'ok') { ok += a; if (p.kind === 'arc') arcOk += a; } else if (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')) { wait += a; if (!t0 || (p.part !== 'p' && isBeforeSurgery(p, t0))) waitB += a - (old[p.id] || 0); } /* tr: a part of a cheque in hand moved by a joint re-split */ else if (p.st === 'bounce') bounce += a; if (p.part === 'p' && (p.st === 'ok' || p.st === 'wait')) gotP += a - (old[p.id] || 0); }
  let rfPaid = 0, rfOpen = 0, rfOld = 0; for (const r of rfs || []) { const a = Number(r.amount) || 0; if (r.st === 'paid') { rfPaid += a; if (r.paidAt && String(r.paidAt) < np) rfOld += a; } else if (r.st === 'open') rfOpen += a; }
  const paid = ok - rfPaid, rest = total - paid - wait;
  return { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk, besideParts /* owed, but of neither part of the plan (calculatePartCosts) */, ...(rfOld ? { rfOld } : {}) /* given back before the new plan of a paper file: no refund of the plan's money */, ...(before && before.course ? { oldSite: before.course, oldOf: before.of } : {}) /* received by the site for the old course of a paper file */, gotP /* received for the prosthesis part */, waitB /* cheques in hand; once the surgery has begun only those of the surgery part that were in hand before it */ };
}
/* the invoices outside the plan (OUTSIDE_PLAN_TOTALS) are owed too. A line of a second delivery that is on a service of «سایر» is owed as that second delivery (addOwedSessionAmounts), not here too */
function addOutsidePlanInvoices(r, o) {
  let x = (OUTSIDE_PLAN_TOTALS && OUTSIDE_PLAN_TOTALS.plans[o.id]) || 0; if (!x) return;
  for (const s of listOwedSecondDeliveries(o)) x -= OUTSIDE_PLAN_TOTALS.ofSession(o.id, s.key); if (!x) return;
  if (o._fx7gate && o._fx7gate !== 'deliv') { const used = Math.min(Math.max(0, r.paid - paperCourseMoney((typeof o.data === 'string' ? parseJsonOr(o.data, {}) : o.data) || {}, r) /* not the money of the old course of a paper file */), x); r.xtra = x; r.xtraPaid = used; r.paid -= used; r.rest = r.total - r.paid - r.wait; return; } /* the plan's payment gate does not count money paid for other services */
  r.total += x; r.rest = r.total - r.paid - r.wait; r.credit = balanceCredit(r); r.xtra = x;
}
/* the second deliveries of the final crown whose typed amount is owed in the file (sessionAmountOwedInFile), { at, a, key: the session in the works of the invoices } */
function listOwedSecondDeliveries(o) {
  const pr = (typeof o.pros === 'string' ? parseJsonOr(o.pros, null) : o.pros) || {};
  return (Array.isArray(pr.sess) ? pr.sess : []).map(s => ({ at: String((s && s.at) || ''), a: sessionAmountOwedInFile(s), key: s ? prosthesisSessionKey(s) : '' })).filter(x => x.a > 0);
}
/* owner, 2026-12-26: no discount on the row of a second delivery the file owes. The discount of a form is of the whole form, so one with such a row takes none of a person's own; those of the
   plan (old: the invoice as recorded holds them) are not of that row and stay. c: the invoice as counted for a person's save → the refusal or '' */
function findSecondDeliveryDiscountError(o, c, old) {
  if (c.discC + c.discD <= (old ? (getInvoiceGlobalDiscount(old) || 0) + getInvoiceCashDiscount(old) : 0)) return ''; const K = new Set(listOwedSecondDeliveries(o).map(s => s.key));
  return c.lines.some(l => Number(l.amt) > 0 && K.has(prosthesisSessionOfWork(l.wk))) ? 'روی «تحویل مجدد روکش» تخفیف ممکن نیست. تخفیف را صفر کنید؛ اگر تخفیف برای خدمت دیگری از همین روز است، ردیف تحویل مجدد را از این صورتحساب بردارید (خودش جدا در صورتحساب خودکار همان روز می‌آید). اگر مبلغ تحویل مجدد اشتباه است، همان مبلغ را اصلاح کنید.' : '';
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
function paidForSecondDeliveries(o, r, pays, rfs, agreedInCash) {
  const read = (v, z) => (typeof v === 'string' ? parseJsonOr(v, {}) : v) || z, d = read(o.data, {}), sg = read(o.surg, {}), C = calculatePartCosts(o, r), S = C.S + (Number(r.othOpen) || 0), H = Number(r.healOpen) || 0 /* healing of the open sessions: owed now, with the work done */, done = surgeryDoneCost(o, C.S - H, H);
  const now = done === null ? S : Math.min(S, done + H), more = Math.max(0, now - C.S0), t1 = more > 0 && firstSurgeryTime(d, sg) && sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '', more0 = t1 ? Math.min(more, surgeryDifferenceBefore(d, sg, r, C, t1)) : more;
  /* the services outside the plan are paid first, by the cash that was there before the second delivery; the rest of them waits */
  const SD = sessionAmountsOwed(o), arc = paperCourseMoney(d, r), got = r.paid + (r.xtraPaid || 0), x = Number(r.xtra) || 0, t2 = SD.reduce((t, s) => s.at < t ? s.at : t, '~');
  const E = listMoneyEvents(o, r, pays, rfs), P = E.filter(e => e.row && e.a > 0).map(e => ({ at: e.t, a: e.a, p: e.p, row: e.row })), backs = E.filter(e => e.back), back = backs.reduce((t, e) => t + e.back, 0);
  const xPaid = Math.min(x, Math.max(0, got - arc - P.reduce((t, v) => t + (v.row.st === 'ok' && v.at >= t2 ? v.a : 0), 0)));
  /* a correction that moved cost from the prosthesis part to the surgery part: until then that cost was of the prosthesis part */
  const moved = Math.min(more - more0, Math.max(0, -C.dP)), open = { base: Math.min(now, C.S0), more: more0, ses: 0, next: S - now, pros: C.P - r.sesOwed + moved, other: Math.max(0, r.besideParts - arc) + x - xPaid }, paid = { all: 0, s: 0, cash: 0, of: new Map() }; let again = 0, prosByS = 0;
  const pay = (v, m) => { for (const k of !v.p ? ['base', 'more', 'ses', 'next', 'pros', 'other'] : agreedInCash ? ['ses', 'pros', 'base', 'more', 'next', 'other'] : ['base', 'ses', 'next', 'pros', 'more', 'other']) { const c = Math.min(m, open[k]); open[k] -= c; m -= c; if (k === 'pros' && !v.p) prosByS += c;
    if (k === 'ses' && c > 0) { paid.all += c; if (!v.p) paid.s += c; if (v.row.st === 'ok') paid.cash += c; paid.of.set(v.row, (paid.of.get(v.row) || 0) + c); } } return m; };
  /* transfers, a paper course and services outside the plan are taken off what came first; money given back off the money of each part (moneyLeftByPart) that was there before the second delivery */
  const cut = new Map(), take = (L, m) => { for (const v of L) { const c = Math.min(Math.max(0, m), v.a - (cut.get(v) || 0)); cut.set(v, (cut.get(v) || 0) + c); m -= c; } return m; };
  const inTime = P.slice().sort((v, w) => v.at < w.at ? -1 : v.at > w.at ? 1 : 0), had = [false, true].map(p => inTime.filter(v => v.p === p && v.at < t2)) /* the surgery part, the prosthesis part */;
  take(inTime, P.reduce((t, v) => t + v.a, 0) - back - (got + r.wait - arc - xPaid));
  if (back) { const [s, p] = had.map(L => L.reduce((t, v) => t + v.a - cut.get(v), 0)), X = moneyLeftByPart(o, r, had.flat().map(v => ({ t: v.at, a: v.a - cut.get(v), p: v.p })).concat(backs), 0), ofP = Math.min(back, Math.max(0, p - X.p));
    take(inTime, take(had[1], ofP) + take(had[0], back - ofP));
    /* surgery money that was given back because the surgery cost less, and it costs more again: that cost is owed from the time it rose, like any other cost above what was paid for: a payment before it was not for it */
    again = Math.min(X.less, Math.max(0, open.base - X.s)); open.base -= again; }
  const T = SD.map(x => ({ at: x.at, k: 'ses', a: x.a })).concat(again > 0 ? [{ at: surgeryCostChangedAt(sg), k: 'more', a: again, back: 1 }] : [], more > more0 ? [{ at: t1, k: 'more', a: more - more0 }] : [], P).sort((x, y) => x.at < y.at ? -1 : x.at > y.at ? 1 : (x.row ? 1 : 0) - (y.row ? 1 : 0));
  /* the file asks the more of the surgery cost only for what the money of the surgery part that was there does not hold (prosthesisPaidAsSurgery): the rest of it is paid, and the prosthesis waits for as much */
  const heldForMore = () => { const had = P.filter(v => !v.p && v.at < t1).reduce((t, v) => t + v.a - (cut.get(v) || 0), 0), ahead = prosthesisPaidAsSurgery(o, r, pays, null); return Math.max(0, had - (ahead ? ahead.all : 0) - C.S0 - more0); };
  let above = [];
  for (const x of T) {
    if (!x.row) { let a = x.a; if (x.k === 'more' && !x.back) { const c = Math.min(open.pros, moved); open.pros -= c; a -= moved - c; if (!back) { const v = Math.min(a, prosByS, heldForMore()); a -= v; open.pros += v; } } open[x.k] += a; above = above.map(y => ({ v: y.v, m: pay(y.v, y.m) })); continue; }
    above.push({ v: x, m: pay(x, x.a - cut.get(x)) });
  }
  return paid;
}
/* healing abutments the patient gave back (sg.hlBack) are not owed */
function subtractReturnedHealing(r, sg) {
  const back = Math.max(0, Number(sg.hlBack) || 0); if (!back || r.lost) return;
  r.total -= back; r.rest -= back; r.credit = balanceCredit(r); r.hlBack = back;
}
/* the healing of the sessions of a surgery not finished yet that the plan's total does not have is owed from its day on (owner, 2026-12-26); after the finish it is in the surgery
   difference */
function addOpenHealing(o, r, sg) {
  if (r.lost || !Array.isArray(sg.sessions) || !sg.sessions.length) return; /* most files of a list: nothing to read the plan for */
  const a = sumPendingHealing(typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg); if (!(a > 0)) return;
  r.total += a; r.rest += a; r.credit = balanceCredit(r); r.healOpen = a;
}
/* sinceSurgery: what was received for the surgery part since its first session, without what was for the old course of a paper file (r.oldOf) and what paid a typed second delivery (second) */
function receivedSinceSurgery(o, r, sg, pays, second) {
  const t0 = firstSurgeryTime(typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg), old = r.oldOf || {}; if (!t0) return 0;
  return (pays || []).reduce((s, p) => s + (p.part !== 'p' && !isBeforeSurgery(p, t0) && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))) ? (Number(p.amount) || 0) - (old[p.id] || 0) - ((second && second.of.get(p)) || 0) : 0), 0);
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
