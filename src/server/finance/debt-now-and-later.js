/* what a patient owes now, what is owed later and when, and the badge «بدهکار» / «بستانکار» on the cards */
/* td1 (owner, 2026-12-14): the prosthesis part is settled on the impression day — until then (isProsthesisPartDue) «مغایرت» is measured on the
   surgery part only (its share of the plan total, as getStepPaymentShortfall, plus an open surgery cost difference); after that on the whole balance */
function getSettlementRemainder(o, b) { try { if (isProsthesisPartDue(o, o._visits)) return Number(b.rest) || 0; const d = parseJsonOr(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  if (!pt || !(Number(pt.P) > 0) || !T) return Number(b.rest) || 0;
  const open = Math.min(Number(b.rest) || 0, calculatePartCosts(o, b).S + (Number(b.short) || 0) - receivedForSurgeryPart(o, b)); return open > 0 ? open : Math.min(0, Number(b.rest) || 0); /* paid ahead for the prosthesis is no «اضافه» */ } catch (e) { return Number(b.rest) || 0; } }

const RCM_MIN = 100000;

/* (4) the badge on reception cards: owed now (discharge gate after surgery; the whole rest after the prosthesis is done) or credit */
/* td2 #7 / #9 (owner, 2026-12-17): one «owed now» for every place (badges on the cards of reception, the consultant, the accountant and the manager, the
   patient file header): credit c, or debt d = after surgery the whole surgery part (option 3 too: its agreed % only lets the patient go to surgery /
   be discharged, the rest is still owed) plus an open surgery cost difference, after the prosthesis is done the whole rest; before surgery the surgery part (option 3 and 70% cash or more: that part of it) is owed from the day of the surgery on, and until then it is
   shown as due before the surgery */
/* td3 #12 / #14 (owner, 2026-12-20): the same answer, split by what each amount is for (d = owed now, why = its parts; later = owed later, each with
   when it is due — never shown as plain debt): after a surgery session the cost of the session(s) done is owed now and the rest of the surgery part
   waits «برای جلسه‌ی بعد»; option 3 («۷۰٪ نقد») owes its % of the surgery part, the remaining % waits until the uncovering / impression day; the
   prosthesis part waits until the day of the impression and is an amount of its own from then on (owner, 2026-12-27); after the delivery everything is owed now. */
async function calculateDebtOrCredit(db, o, b) {
  b = b || await loadPatientBalance(db, o); const c = Math.max(0, Number(b.credit) || 0) + (Number(b.creditW) || 0);
  if (c > 0) return { d: 0, c, cw: Number(b.creditW) || 0, why: [], later: [] }; /* cw: the part waiting for cheques */
  if (b.hold || b.lost || !(Number(b.rest) > 0)) return { d: 0, c: 0, why: [], later: [] };
  const own = shortageReasons(b), w = await owedNowAndLater(db, o, b); if (own.length) { w.why = own.concat(w.why); w.d += own.reduce((s, x) => s + x.a, 0); } return w;
}
const DEBT_REASON_LABELS = { surg: 'پارت جراحی', ses: 'هزینه‌ی جلسه‌ی جراحی انجام‌شده', heal: 'هزینه‌ی هیلینگ', diff: 'اختلاف هزینه‌ی جراحی', all: 'مانده‌ی پرونده',
  pre: 'پارت جراحی — پیش از جراحی', next: 'برای جلسه‌ی بعد جراحی', pros: 'پارت پروتز — تا روز قالب‌گیری', prosNow: 'پارت پروتز', rest: 'مانده‌ی پرونده — تا روز قالب‌گیری', paper: 'مانده‌ی پرونده‌ی کاغذی',
  moved: 'کسری بعد از انتقال بستانکاری', given: 'کسری بعد از استرداد' /* a cheque bounced after its money was moved to another file or given back (moneyGoneWithBouncedCheque) */ };
const shortageReasons = b => { const s = Math.round(Number(b.short) || 0), m = Math.round(Number(b.moved) || 0); return [[m, 'moved'], [s - m, 'given']].filter(x => x[0] > 0).map(([a, k]) => ({ a, t: DEBT_REASON_LABELS[k], k })); };
/* owner, 2026-12-28: the rest of the surgery part is said by its amount, never as the plan's percent: reception may take the money in another way than the plan says (more cheques, less cash) */
const SURGERY_REST_LABEL = 'مانده‌ی پارت جراحی';
/* the rest after reception's «۷۰٪ نقد، بقیه روز قالب‌گیری»: said as a debt with its day (owner, 2026-12-28) */
const SURGERY_DEBT_LABEL = 'بدهی پارت جراحی';
/* nine1: the plan's own cheque for the rest, said with its name so that reception sees it is missing */
const MISSING_CHEQUE_LABEL = 'بقیه‌ی پارت جراحی (چک ثبت نشده)';
/* the appointments whose day has come and which decide what is due (o._visits: read already with many others) */
const DUE_VISITS_SQL = "SELECT plan, kind, st, day FROM appts WHERE plan IN (?) AND kind IN ('surg','tooth','soft','uncover','impr') AND st IN ('set','done') AND day<=?";
async function loadDueVisits(db, o) { return o._visits || (await db.prepare(DUE_VISITS_SQL).bind(o.id, tehranDay()).all()).results; }
/* nine1 (owner, 2026-12-24): what is due before the surgery is today's debt from the day of the surgery on: referred to the surgeon, or a surgery appointment (the one of a plan
   confirmed with «جراحی امروز» too) for today or an earlier day that is still open */
async function surgeryDayReached(db, o) { return o.queue === 'surgery' || (await loadDueVisits(db, o)).some(x => x.st === 'set' && ['surg', 'tooth', 'soft'].includes(x.kind)); }
/* a surgery without an implant (graft, extraction, impacted tooth) has no uncovering and, unless one is booked, no impression: the rest of its part has no later day and is due
   when the surgery ends */
async function hasNoVisitAfterSurgery(db, o) {
  const sg = parseJsonOr(o.surg, {}) || {}; if (!sg.stopped && restWaitsForImpression(parseJsonOr(o.data, {}) || {})) return false; /* it was agreed for the impression of the prosthesis */ if (!sg.finished || sg.arc || !Array.isArray(sg.sessions) || !sg.sessions.length || hasImplantInPlace(sg)) return false;
  return !(await db.prepare("SELECT id FROM appts WHERE plan=? AND kind IN ('uncover','impr') AND st IN ('set','done') UNION ALL SELECT id FROM tasks WHERE plan=? AND kind IN ('uncover','impr') AND done=0 LIMIT 1").bind(o.id, o.id).first());
}
/* an implant of the sessions that stayed (the last record of its tooth) */
function hasImplantInPlace(sg) { const st = {}; (sg.sessions || []).forEach(s => Object.keys((s && s.imp) || {}).forEach(k => { const m = s.imp[k] || {}; st[k] = !(m.rs === 'fail' && !Number(m.rep)); })); return Object.values(st).some(Boolean); }
/* the rest of the surgery part (after the agreed cash) is due once the patient comes for the uncovering or the impression (an appointment today or
   done, sent to the prosthesis doctor, an uncovering recorded, or the prosthesis started) */
async function surgeryRestDueNow(db, o) {
  if (restWaitsForImpression(parseJsonOr(o.data, {}) || {})) { const V = await loadDueVisits(db, o); return isImpressionDayReached(o, V) || V.some(x => x.kind === 'impr') || await hasNoVisitAfterSurgery(db, o); } /* reception's «70%»: the impression, not the uncovering */
  const pr = parseJsonOr(o.pros, null) || {};
  if (isProsthesisInProgress(pr) || pr.stage === 'done' || (pr.unc && typeof pr.unc === 'object' && Object.keys(pr.unc).length)) return true;
  const pf = parseJsonOr(o.pref, null); if (pf && pf.day && pf.day <= tehranDay() && !['chkp', 'check', 'rpr', 'pother'].includes(pf.kind)) return true;
  return (await loadDueVisits(db, o)).some(x => x.kind === 'uncover' || x.kind === 'impr') || await hasNoVisitAfterSurgery(db, o);
}
/* the surgery part for the sheet of its receipts: { cost, got, free } — the work done (or the plan) with its difference and open other services;
   the money received for it; what of the forgiven money is of this part */
async function loadSurgeryPartAccount(db, o) {
  const b = await loadPatientBalance(db, Object.assign({}, o, { _fx7gate: 'dis' })), C = calculatePartCosts(o, b), cost = C.S + (Number(b.othOpen) || 0);
  const got = receivedForSurgeryPart(o, b), free = (Number(b.waived) || 0) - (Number(((parseJsonOr(o.surg, {}) || {}).m52d || {}).amt) || 0) - C.wP;
  return { cost: Math.round(cost), got: Math.round(got - (Number(b.short) || 0)), free: Math.round(Math.max(0, free)) };
}
/* the debt of the plan; the shortage of a bounced cheque (b.short) is not in it (calculateDebtOrCredit) */
async function owedNowAndLater(db, o, b) {
  const short = Number(b.short) || 0, rest = Math.max(0, (Number(b.rest) || 0) - short), pr = parseJsonOr(o.pros, null) || {};
  if (pr.stage === 'done') { if (!(rest > 0)) return { d: 0, c: 0, why: [], later: [] }; const x = splitBalanceByPart(o, b, 1); x.sRest -= short; const two = x.sRest > 0 && x.pRest > 0; /* both parts owed: two amounts */
    return { d: rest, c: 0, why: two ? [{ a: x.sRest, t: DEBT_REASON_LABELS.surg, k: 'surg' }, { a: x.pRest, t: DEBT_REASON_LABELS.prosNow, k: 'prosNow' }] : x.sRest <= 0 && x.pRest > 0 && Math.round(x.pRest) === Math.round(rest) ? [{ a: rest, t: DEBT_REASON_LABELS.prosNow, k: 'prosNow' }] : [{ a: rest, t: DEBT_REASON_LABELS.all, k: 'all' }], later: [] }; }
  const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {}, ses = Array.isArray(sg.sessions) ? sg.sessions.length : 0;
  /* the surgery part and what was paid for the plan, exactly as the payment gate reads them (getStepPaymentShortfall) */
  const bg = await loadPatientBalance(db, Object.assign({}, o, { _fx7gate: 'dis' })), pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  let S = pt ? Math.max(0, Number(pt.S) || 0) : T; if (pt && (Number(pt.S) || 0) + (Number(pt.P) || 0) > 0 && T) S = Math.round(S * T / ((Number(pt.S) || 0) + (Number(pt.P) || 0)));
  const got = receivedForSurgeryPart(o, bg); /* the same money as the settlement of the difference counts (surgeryDifferenceMissing) */
  const agreed = getSurgeryCashAgreed(d, S, T, bg), o3 = agreed !== null && !(await surgeryRestDueNow(db, o)), cap = o3 ? agreed : S, O3 = isPartialCashOption(d) || (bg.surgIn && bg.surgIn.n) ? SURGERY_REST_LABEL : MISSING_CHEQUE_LABEL,
    seventy = isSeventyCashChoice(d.pay), O3L = restWaitsForImpression(d) ? SURGERY_DEBT_LABEL + ' — روز قالب‌گیری پرداخت می‌شود' : (seventy ? SURGERY_DEBT_LABEL : O3) + (hasImplantInPlace(sg) || getPlannedImplants(d).n > 0 || (pt && Number(pt.P) > 0) ? ' — تا روز آنکاوری/قالب‌گیری' : ' — بعد از پایان جراحی');
  const H = Number(bg.healOpen) || 0 /* healing of the open sessions: owed now, apart from the surgery part */, E = calculatePartCosts(o, bg).S - H /* what the surgery part costs with the work done; returned healings and a change of the prosthesis are not in it */, L = [], add = (a, k, now, t) => { if (a > 0) L.push({ a: Math.round(a), k, now, t: t || DEBT_REASON_LABELS[k] }); };
  const done = surgeryDoneCost(o, E, H);
  if (!b.treated) { add(cap, 'pre', await surgeryDayReached(db, o) ? 1 : 0); if (o3) add(S - cap, 'o3', 0, O3L); }
  else if (done !== null) { const Ss = E + sumPendingOtherServices(sg);
    if (o3) { const x = Math.max(0, Math.min(done, E) - S) /* going on again: the extra work of the end before */; add(Math.min(done, cap) + x, 'ses', 1); add(cap - done, 'next', 0); add(Ss - cap - x, 'o3', 0, O3L); }
    else { add(done, 'ses', 1); add(Ss - done, 'next', 0); } }
  else {
    if (o3) { const base = Math.min(E, cap), x = Math.max(0, E - S); add(base, 'surg', 1); add(x, 'diff', 1); add(E - base - x, 'o3', 0, O3L); }
    else { const base = Math.min(E, S, agreed === null ? S : agreed), x = Math.max(0, E - S); add(base, 'surg', 1); add(x, 'diff', 1); add(E - base - x, 'surg', 1); } }
  /* payments fill the amounts in their order (what is owed now first); healing by its own rule */
  const sum = f => L.reduce((s, x) => s + (f(x) ? x.a : 0), 0), heal = b.treated ? openHealingOwed(bg, sum(x => x.now), sum(x => x.k === 'next'), got) : 0;
  let left = got - (H - heal), sr = heal; for (const x of L) { const p = Math.min(left, x.a); left -= p; x.a -= p; sr += x.a; }
  add(heal, 'heal', 1);
  { const [m, n] = L.filter(x => x.k === 'surg'); if (n) { m.a += n.a; n.a = 0; } } /* the agreed cash and the rest of the part: one amount */
  /* 70% or more agreed in cash: money received for the prosthesis part does not stand for the rest of the surgery part (its cheque that is not recorded); that rest stays named and
     is asked for at its own time */
  if (agreed !== null) { const a = Math.round(Math.min(rest - Math.min(rest, sr), surgeryPartOwedByPart(o, bg) - sr)), x = L.find(y => y.k === (o3 ? 'o3' : 'surg') && y.a > 0); if (a > 0) { sr += a; if (x) x.a += a; else L.push({ a, k: o3 ? 'o3' : 'surg', now: o3 ? 0 : 1, t: o3 ? O3L : O3 }); } }
  let now = L.filter(x => x.now && x.a > 0), dn = Math.min(rest, now.reduce((s, x) => s + x.a, 0)); const later = L.filter(x => !x.now && x.a > 0);
  if (dn > 0 && dn <= 1e6 && !d.fx6b) { dn = 0; now = []; } /* fix6b A2 (as the gate): a plan confirmed before fix6b — a rounding gap of up to 1,000,000 toman is not owed */
  const pr2 = Math.max(0, rest - Math.min(rest, sr)); if (pr2 > 0) {
    /* what is left after the surgery part: the prosthesis part is what the balance by part says, today's debt from the day of the impression on; the rest of an old paper course is of done
       work: apart, owed with the surgery part; and by its own name anything that is of neither */
    const two = pt && Number(pt.P) > 0, q = Math.min(pr2, two ? Math.max(0, splitBalanceByPart(o, b).pRest) : 0), old = d.arc && d.fx4c && Number(d.arc.vt) > 0 ? pr2 - q : 0 /* what the parts of the plan do not hold */, left = pr2 - q - old;
    const reached = isImpressionDayReached(o, await loadDueVisits(db, o)), put = (a, due, k, t) => { if (!(a > 0)) return; (due ? now : later).push({ a, k, t: DEBT_REASON_LABELS[t || k] }); if (due) dn += a; };
    put(q, reached, reached ? 'prosNow' : 'pros');
    put(left, reached, reached ? 'all' : two ? 'rest' : 'pros', reached ? 'all' : 'rest');
    put(old, reached || b.treated || (old > 0 && await surgeryDayReached(db, o)), 'paper'); }
  return { d: dn, c: 0, why: now.map(x => ({ a: x.a, t: x.t, k: x.k })), later: later.map(x => Object.assign({ a: x.a, t: x.t, k: x.k }, x.k === 'o3' && seventy ? { i: 1 } : {}, x.k === 'o3' && bg.surgIn && bg.surgIn.c + bg.surgIn.q > 0 ? { got: bg.surgIn } : {})) };
}
/* the prosthesis part inside an answer of calculateDebtOrCredit: always shown apart from the surgery part */
const prosthesisDebtToday = w => (w.why || []).reduce((s, x) => s + (x.k === 'prosNow' ? x.a : 0), 0);
let RECEPTION_BADGE_CACHE = { v: '', m: null };
/* the plan rows with their money (o._money, read by loadPatientBalance), many at once: id → row */
async function loadPlansWithMoney(db, ids) {
  const R = {};
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90), q = part.map(() => '?').join(',');
    const [pl, pa, rf, vs] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status, pref FROM plans WHERE id IN (${q})`).bind(...part),
      db.prepare(`SELECT id, plan, kind, amount, st, part, at, upd, note FROM pays WHERE plan IN (${q}) AND st<>'del'`).bind(...part), db.prepare(`SELECT plan, amount, st, paidAt FROM refunds WHERE plan IN (${q})`).bind(...part), db.prepare(DUE_VISITS_SQL.replace('?', q)).bind(...part, tehranDay())]);
    pl.results.forEach(o => { o._money = [{ results: [] }, { results: [] }]; o._visits = []; R[o.id] = o; }); vs.results.forEach(x => { if (R[x.plan]) R[x.plan]._visits.push(x); }); [pa, rf].forEach((x, k) => x.results.forEach(p => { if (R[p.plan]) R[p.plan]._money[k].results.push(p); })); }
  return R;
}
async function loadBalanceBadges(db, ids) {
  const M = {}, R = await loadPlansWithMoney(db, ids);
  for (const id of ids) {
    try { const o = R[id]; if (!o) continue; const w = await calculateDebtOrCredit(db, o);
      /* td3 #14: the badge says what the debt is for (w); an amount waiting for the next surgery session or the uncovering day is its own badge (l), never «بدهکار» */
      const D = (w.later || []).find(x => x.i && x.a >= RCM_MIN), n = (w.later || []).filter(x => (x.k === 'next' || x.k === 'o3') && x !== D), l = n.reduce((s, x) => s + x.a, 0);
      if (w.c >= RCM_MIN) M[id] = { c: w.c }; else if (w.d >= RCM_MIN) { const p = prosthesisDebtToday(w); M[id] = { d: w.d, w: (w.why || []).map(x => x.t).join(' + '), ...(p > 0 ? { p } : {}) }; } /* p: how much of d is of the prosthesis part */
      if (l >= RCM_MIN && !(w.c >= RCM_MIN)) M[id] = Object.assign(M[id] || {}, { l, lw: n.map(x => x.t).join(' + ') });
      if (D && !(w.c >= RCM_MIN)) M[id] = Object.assign(M[id] || {}, { i: D.a, iw: D.t.split(' — ').pop() }); /* a debt with its day */ } catch (e) { }
  }
  return M;
}
/* td2 #9: the same badge on the cartables of the consultant, the accountant and the manager (cache of its own per role) */
const ROLE_BADGE_CACHE = {};
