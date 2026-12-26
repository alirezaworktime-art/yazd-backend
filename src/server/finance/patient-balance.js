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
  addOutsidePlanInvoices(r, o);
  const sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {});
  subtractReturnedHealing(r, sg);
  addOpenOtherServices(r, sg);
  const ahead = prosthesisPaidAsSurgery(o, r, pays); if (ahead) { r.prosAhead = ahead.all; r.prosAheadLate = ahead.late; }
  const held = moneyHeldAfterGivingBack(o, r, pays, rfs); if (held) r.held = held;
  const cash = calculateAgreedCashAfterSurgery(o, r, pays); if (cash !== null) { r.agreedNow = cash.due; r.diffPays = cash.diffPays; }
  r.creditW = r.hold || r.lost ? 0 : Math.max(0, -r.rest - r.rfOpen - r.credit);
  return r;
}
/* owner, 2026-12-24: money above the cost is the patient's credit, with cheques in the plan too. credit = the part that is there in received money (refunds and
   transfers take from it); creditW = the part that stands on cheques still waiting: shown as credit everywhere, given back or moved once they are cashed */
const waitingCreditNote = b => 'بستانکاری ' + formatPersianNumber(b.credit + b.creditW) + ' تومانی این بیمار' + (b.credit > 0 ? ' فعلاً تا ' + formatPersianNumber(b.credit) + ' تومان قابل استرداد یا انتقال است؛ بقیه' : '') + ' بعد از وصول چک‌های در راه قابل استرداد یا انتقال می‌شود.';
/* a patient sent to surgery again: until this surgery ends the difference (sg.diff) is of the end before, and so are the crowns in it (sg.endPrs, kept by toSurgery) */
const endCrownsKept = sg => !sg.finished && sg.endPrs != null;
const crownsInDifference = sg => endCrownsKept(sg) ? sg.endPrs : sg.prs;
/* nine1 (owner, 2026-12-24): what the surgery part and the prosthesis part cost now. The surgery page counts the crowns of the work done in the surgery cost (sg.prs), so a surgery
   difference (sg.diff) can hold a change of the prosthesis: that change (dP) belongs to the prosthesis part. S0 / P0 = the parts of the plan (P0 null: a plan without
   parts); r = the balance. Forgiven money is of the surgery work first. S + P is always the plan with its difference: only the split is told here, no total changes */
function calculatePartCosts(o, r) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), T = Math.max(0, Number(o.total) || 0);
  const pt = d.parts && typeof d.parts === 'object' ? d.parts : null, pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0, S0 = pt ? (pS + pP > 0 && T ? Math.round(pS * T / (pS + pP)) : pS) : T, P0 = pt && pS + pP > 0 ? Math.max(0, T - S0) : null;
  const diff = Number(r.diff) || 0, prs = Number(crownsInDifference(sg)), waived = Number(r.waived) || 0; let dP = 0;
  if (P0 !== null && diff && !sg.arc && sg.prs != null && Number.isFinite(prs)) { dP = Math.round(prs - P0); if (!endCrownsKept(sg) && (Number(sg.actual) || 0) - (Number(sg.planned) || 0) !== diff) dP = diff > 0 ? Math.min(diff, Math.max(0, dP)) : 0; /* going on again after its end, sent before endPrs was kept */ }
  const free = waived - (Number((sg.m52d || {}).amt) || 0), wP = Math.min(Math.max(0, dP), Math.max(0, free - Math.max(0, diff - dP)));
  return { S0, P0: P0 || 0, dP: dP - wP, S: Math.max(0, S0 + diff - dP - (waived - wP) - (Number(r.hlBack) || 0)), P: Math.max(0, (P0 || 0) + dP - wP) };
}
const balanceCredit = r => r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen);
/* the time the first session of the surgery was recorded (a paper course is not the surgery of the plan), '' before it */
function firstSurgeryTime(sg) { const s = !sg.arc && (Array.isArray(sg.sessions) ? sg.sessions : []).find(x => x && !x.arc); return s ? String(s.savedAt || s.at || '') : ''; } /* savedAt: the clock of the server, like the time of a payment */
/* money recorded for the surgery part (or without a part) that paid the prosthesis part of the plan ahead: { all, late } or null. What came before the surgery is of the plan as it was
   then: its surgery part first, then its prosthesis part; only what is above both is for a later difference. late: the same for a file paid in full after the surgery and before its cost
   changed (a correction): what is above the surgery part and the difference settled by then. Any other money after the surgery is for the surgery part with its difference first */
function prosthesisPaidAsSurgery(o, r, pays) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg); if (!t0 && !(r.diff > 0)) return null;
  const C = calculatePartCosts(o, r), room = C.P0 - (Number(r.gotP) || 0); if (!(room > 0)) return null;
  const old = r.oldOf || {}, gone = paperCourseMoney(d, r) - Math.max(0, Number(r.oldSite) || 0) + (Number(r.rfOld) || 0) /* the old course of a paper file (oldOf: its share of the payments of the site), and what was given back before its new plan */, P = (pays || []).filter(p => p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))), sum = f => P.reduce((s, p) => s + (f(p) ? (Number(p.amount) || 0) - (old[p.id] || 0) : 0), 0) - gone, fit = v => Math.max(0, Math.min(room, v));
  const early = t0 ? fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t0)) - C.S0) : 0; let all = early;
  const t1 = !t0 ? '~' /* a difference without the time of a session: as if all came before it */ : sg.finished && r.diff > 0 ? surgeryCostChangedAt(sg) : '';
  if (t1 > t0 && sum(p => isBeforeSurgery(p, t1)) >= C.S0 + C.P0) {
    const settled = Number(sg.settledDiff) || 0, sp = sg.settlePaid, sw = sg.settledWas, [was, prs] = t0 && sg.settledAt && String(sg.settledAt) < t1 ? [settled, sg.settledPrs] : sp && sp.n === sg.settleN ? [Number(sp.was) || 0, sp.prs] : sw && sw.n === sg.settleN ? [Number(sw.was) || 0, sw.prs] : [Number(sg.settleN) > 1 ? settled : 0];
    const work = was - (prs != null ? Number(prs) - C.P0 : 0); /* of what was settled by then, the surgery work: without what the crowns had changed (settledPrs; not kept with an earlier settlement: all of it) */
    const free = Math.max(0, (Number(r.waived) || 0) - (Number((sg.m52d || {}).amt) || 0)); /* forgiven money was not paid */
    all = Math.max(early, fit(sum(p => p.part !== 'p' && isBeforeSurgery(p, t1)) - C.S0 - Math.max(0, Math.min(work, r.diff - C.dP) - free)));
  }
  return all > 0 ? { all, late: all - early } : null;
}
/* what the parts of the plan cost now, kept with money that is given back (column pc of its row in refunds or pays): a session, a correction, another discount or another plan afterwards
   does not change what that money was. A refund is registered first and paid out later: the costs are those of the day it is paid (at), or of the netting that left it open. b = the balance
   (loadPatientBalance) */
const partCostsForRefund = (o, b, at) => { const C = calculatePartCosts(o, b); return JSON.stringify({ S: C.S + (Number(b.othOpen) || 0), P: C.P, S0: C.S0, ...(at ? { at } : {}) }); };
/* the same for money given back before pc was kept, as far as the file still tells it, at the time t it was paid out: before the surgery the plan's own parts, after it without what the
   corrections, the forgiven amounts, the cash discount and the returned healings changed since; with a session recorded after the refund the cost is taken as the plan's */
function partCostsAt(o, r, sg, t, t0) {
  const L = x => (Array.isArray(x) ? x : []).filter(Boolean), sum = (l, f) => l.reduce((s, x) => s + (Number(f(x)) || 0), 0), began = !!t0 && t >= t0 && !sg.arc && sg.finished && !L(sg.sessions).some(s => String(s.savedAt || s.at || '') > t);
  const F = L(sg.fixl).filter(f => String(f.at) > t), later = l => sum(l.filter(x => String(x.at) > t && !x.fg), x => x.a), cut = began && sg.m52d && String(sg.m52d.at || '') <= t ? sg.m52d : undefined;
  const diff = began ? r.diff - sum(F, f => f.x) : 0, prs = sg.prs == null ? undefined : Number(sg.prs) - sum(F, shareMovedByFix);
  return calculatePartCosts(Object.assign({}, o, { surg: Object.assign({}, sg, { prs, m52d: cut, actual: (Number(sg.planned) || 0) + diff }) }),
    { diff, waived: began ? Math.max(0, r.waived - later(L(sg.wvLog)) - (cut ? 0 : Number((sg.m52d || {}).amt) || 0)) : 0, hlBack: began ? Math.max(0, (Number(r.hlBack) || 0) - later(L(sg.hlLog))) : 0 });
}
/* the money of each part that is still here { s, p } when some was paid back to the patient or moved to another file as his credit; null when none was. Money goes back off what the parts
   cost at that time (partCostsForRefund, partCostsAt): first what was paid for the surgery above its cost (it paid the prosthesis part only with what is above the plan's surgery part too: a file
   with its surgery part alone paid has no prosthesis money, and what is left counts for the surgery when it costs more again), then what was paid for the prosthesis above its cost — a crown that was refunded is prosthesis
   money and waits for the prosthesis when it is in the file again — and only then the money of the plan itself, the prosthesis part first. less: of the surgery money given back,
   what was above the surgery cost of that time (when the surgery costs more afterwards it is owed again). Money of the old course of a paper file is of no part, and what went out before its new plan
   (newPlanTime) came off the money of that time: it is no money given back of the plan */
function moneyHeldAfterGivingBack(o, r, pays, rfs) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), np = newPlanTime(d), old = r.oldOf || {};
  const E = []; for (const p of pays || []) { const a = (Number(p.amount) || 0) - (old[p.id] || 0); if (p.st !== 'ok' && !(p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'))) continue; E.push({ t: String(p.at || ''), a, p: p.part === 'p', back: a < 0 && /^cm-/.test(String(p.id || '')) && !(String(p.at || '') < np) ? -a : 0, pc: p.pc }); }
  for (const x of rfs || []) if (x.st === 'paid' && Number(x.amount) > 0) E.push(x.paidAt && String(x.paidAt) < np ? { t: String(x.paidAt), a: -Number(x.amount) } : { t: String((parseJsonOr(x.pc, null) || {}).at || (!x.pc && x.paidAt) || x.at || ''), back: Number(x.amount), pc: x.pc });
  if (!E.some(x => x.back)) return null;
  const sg = typeof o.surg === 'string' ? (parseJsonOr(o.surg, {}) || {}) : (o.surg || {}), t0 = firstSurgeryTime(sg), C = calculatePartCosts(o, r);
  let s = Math.max(0, Number(r.oldSite) || 0) - paperCourseMoney(d, r) /* the rows of the form that paid the old course; the shares of the other payments (oldOf) are off their amounts */, p = 0, less = 0, begun = false;
  const spill = c => { const v = Math.max(0, Math.min(s - c.S, c.P - p)); s -= v; p += v; }; /* recorded for the surgery part, above it: it paid the prosthesis part */
  E.sort((x, y) => x.t < y.t ? -1 : x.t > y.t ? 1 : (x.back ? 1 : 0) - (y.back ? 1 : 0));
  for (const x of E) {
    if (!begun && t0 && x.t >= t0) { begun = true; spill({ S: C.S0, P: C.P0 }); }
    if (!x.back) { if (x.p) p += x.a; else s += x.a; continue; }
    const pc = parseJsonOr(x.pc, null), c = pc || partCostsAt(o, r, sg, x.t, t0), oth = pc ? 0 : Number(r.othOpen) || 0; spill({ S: Math.max(c.S, Number(c.S0) || 0), P: c.P }); let left = x.back; const off = m => { const v = Math.min(left, Math.max(0, m)); left -= v; return v; };
    { const v = off(s - c.S - oth); s -= v; less += v; } p -= off(p - c.P); p -= off(p); s -= left;
  }
  if (!begun) spill({ S: C.S0, P: C.P0 }); { const v = Math.max(0, Math.min(Number(r.prosAheadLate) || 0, s - C.S0, C.P0 - p)); s -= v; p += v; }
  return s < 0 ? { s: 0, p: p + s, less } : { s, p, less };
}
/* the time the new plan of a paper file was confirmed (arc.np); '' = none, or a plan confirmed before that was kept */
const newPlanTime = d => (d.fx4c && d.arc && d.arc.vt != null && d.arc.np) || '';
/* the money of a paper file that was for its old course: its earlier payments, and what the site had received for it when a new plan was confirmed (b.oldSite, splitMoneyBeforeNewPlan) */
const paperCourseMoney = (d, b) => d.arc && d.fx4c && d.arc.vt != null ? Math.min((Number(b.arcOk) || 0) + (Number(b.oldSite) || 0), Number(d.arc.vt) || 0) : 0;
/* the deposit of the consultation, recorded by the confirm of a plan or by its correction (correctDeposit): money of that plan, never of the old course of a paper file */
const isConsultationDeposit = (plan, p) => { const pre = 'dep-' + String(plan).slice(0, 36) + '-', id = String(p.id || ''); return id.startsWith(pre) && /^(f|[xc][0-9a-z]{8,})(-r\d+)?$/.test(id.slice(pre.length)); };
/* received with «بیعانه» written on it: also what the settlement sheet of the consultant or of reception takes, whatever the patient pays with it. On a paper file it pays the old course first; only what is above that is a deposit */
const isNotedDeposit = p => /^dep-/.test(String(p.id || '')) || String(p.note || '').includes('بیعانه');
/* the money of a paper file at the time `at` its new plan was confirmed. What the site had received before was for the paper course, up to what that course (d.arc.vt) was owed;
   but the deposit of the consultation is the plan's: its time (when the page took it) can be before the confirm reached the server. So is a payment entered on a later day with the day of the confirm (stored at noon).
   An earlier payment that the statement of the paper file counted (arc.se) stays the course's, whatever its day is corrected to.
   What was given back or moved to another file by then came off what was above the paper course first, then off the deposit of the consultation, then off the course.
   arcs: the rows of the form; pre: the other money but the deposit of the consultation; deposit: what is left of that deposit, and what a payment noted «بیعانه» holds above the paper course; course: the part of pre that paid the paper course; of: { payment id: its amount in course },
   the oldest first; out: given back or moved away since. Counted from the payments every time, so a payment, a refund or a transfer changed or undone later is followed */
function splitMoneyBeforeNewPlan(o, d, pays, rfs, at) {
  const entry = getPaperEntryDay(o, d), noon = tehranDay(at) + 'T08:30:00.000Z', counted = d.arc.se || [], before = t => !!t && String(t) < at, L = [], of = {}; let arcs = 0, paid = 0, dep = 0, noted = 0, back = 0, out = 0;
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (!(p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))) continue;
    if (p.kind === 'arc') arcs += a; else if (a < 0) { if (before(p.at)) back -= a; else out -= a; } else if (counted.includes(p.id) || (before(p.at) && p.at !== noon)) { const site = tehranDay(p.at) >= entry && !counted.includes(p.id); if (site && isConsultationDeposit(o.id, p)) dep += a; else { paid += a; if (site && isNotedDeposit(p)) noted += a; L.push(p); } } }
  for (const r of rfs || []) { if (r.st !== 'paid') continue; const a = Number(r.amount) || 0; if (before(r.paidAt)) back += a; else out += a; }
  const vt = Number(d.arc.vt) || 0, own = Math.max(0, dep - Math.max(0, back - Math.max(0, arcs + paid - vt))), pre = paid - back + dep - own, due = Math.max(0, vt - arcs), course = Math.min(pre, due), deposit = own + Math.min(noted, Math.max(0, pre - due)); let left = course;
  L.sort((x, y) => String(x.at) < String(y.at) || (x.at === y.at && String(x.id) < String(y.id)) ? -1 : 1).forEach(p => { const v = Math.min(left, Number(p.amount)); if (v > 0) of[p.id] = v; left -= v; });
  return { arcs, pre, deposit, course, of, out };
}
/* the money received by part { s, p } (cheques in hand too; prosthesisPaidAsSurgery is of p). Of a paper file, what was for its old course is taken off; money given back:
   moneyHeldAfterGivingBack */
function splitReceivedByPart(o, b) {
  const d = typeof o.data === 'string' ? (parseJsonOr(o.data, {}) || {}) : (o.data || {}), arc = paperCourseMoney(d, b); if (b.held) return { s: b.held.s, p: b.held.p };
  const X = { p: Number(b.gotP) || 0 }; X.s = (Number(b.paid) || 0) + (Number(b.wait) || 0) - arc - X.p; if (X.s < 0) { X.p += X.s; X.s = 0; }
  { const v = Math.min(X.s, Number(b.prosAhead) || 0); X.s -= v; X.p += v; }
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
  const C = calculatePartCosts(o, b), old = b.oldOf || {}, mine = (pays || []).filter(p => p.part !== 'p' && (p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')))).map(p => ({ a: (Number(p.amount) || 0) - (old[p.id] || 0), p }));
  /* a plan cheque cashed only after the surgery was in hand on that day like one still waiting */
  const cashedLater = mine.reduce((s, v) => s + (v.p.kind === 'chq' && v.p.st === 'ok' && isBeforeSurgery(v.p, t0) && String(v.p.upd || '') >= t0 ? v.a : 0), 0);
  const cash = getSurgeryCashAgreed(d, C.S0, Math.max(0, Number(o.total) || 0), Object.assign({}, b, { waitB: b.waitB + cashedLater })); if (cash === null) return null;
  /* money of the plan that was given back and the money of a paper course are taken off what was received before the surgery first; what was given back because the surgery cost less than was
     paid (less) is no rest of the plan: it is of the difference (x) when the surgery costs more again */
  const less = b.held ? b.held.less : 0; let pre = 0, off = mine.reduce((s, v) => s + Math.max(0, v.a), 0) - splitReceivedByPart(o, b).s - less - (Number(b.prosAheadLate) || 0) /* received after the surgery: judged below, not taken off what came before it */; const days = {}, own = [], closed = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), diffPays = [];
  for (const v of mine) { if (!(v.a > 0)) continue; const id = String(v.p.id || ''); if (isBeforeSurgery(v.p, t0)) pre += v.a; else if (id.startsWith('st-') || closed.has(id)) { own.push(v); if (closed.has(id)) diffPays.push(id); } else (days[tehranDay(v.p.at)] ||= []).push(v); }
  const cut = Math.min(Math.max(0, off), pre); pre -= cut; off = Math.max(0, off - cut);
  const base = Math.min(C.S0, Math.max(cash, pre)); let r = Math.max(0, Math.min(C.S0, C.S) - base), x = Math.max(0, C.S - r - pre + less); const rest = r;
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
   surgery cost is not paid by the money of the prosthesis part, nor what was given back because it cost less then. The header, the badge, the discharge and the settlement of the difference count alike */
function receivedForSurgeryCost(o, b, got) { const less = b.held ? b.held.less : 0; return b.treated ? Math.min(got, Math.max(Math.min(got + less, calculatePartCosts(o, b).S0) - less, receivedForSurgeryPart(o, b))) : got; }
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
  let ok = 0, wait = 0, bounce = 0, arcOk = 0, gotP = 0, waitB = 0; const t0 = firstSurgeryTime(sg), np = newPlanTime(d), before = np ? splitMoneyBeforeNewPlan(o, d, pays, rfs, np) : null, old = before ? before.of : {};
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (p.st === 'ok') { ok += a; if (p.kind === 'arc') arcOk += a; } else if (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')) { wait += a; if (!t0 || (p.part !== 'p' && isBeforeSurgery(p, t0))) waitB += a - (old[p.id] || 0); } /* tr: a part of a cheque in hand moved by a joint re-split */ else if (p.st === 'bounce') bounce += a; if (p.part === 'p' && (p.st === 'ok' || p.st === 'wait')) gotP += a - (old[p.id] || 0); }
  let rfPaid = 0, rfOpen = 0, rfOld = 0; for (const r of rfs || []) { const a = Number(r.amount) || 0; if (r.st === 'paid') { rfPaid += a; if (r.paidAt && String(r.paidAt) < np) rfOld += a; } else if (r.st === 'open') rfOpen += a; }
  const paid = ok - rfPaid, rest = total - paid - wait;
  return { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk, ...(rfOld ? { rfOld } : {}) /* given back before the new plan of a paper file: no refund of the plan's money */, ...(before && before.course ? { oldSite: before.course, oldOf: before.of } : {}) /* received by the site for the old course of a paper file */, gotP /* received for the prosthesis part */, waitB /* cheques in hand; once the surgery has begun only those of the surgery part that were in hand before it */ };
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
/* «سایر خدمات» of the sessions of a surgery not finished yet are owed now; after the finish they are in the surgery difference */
function addOpenOtherServices(r, sg) {
  let open = 0; try { open = sumPendingOtherServices(sg); } catch (e) { }
  if (!(open > 0) || r.lost) return;
  r.total += open; r.rest += open; r.credit = balanceCredit(r); r.othOpen = open;
}
