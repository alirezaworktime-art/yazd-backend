/* what a patient owes now, what is owed later and when, and the badge «بدهکار» / «بستانکار» on the cards */
/* td1 (owner, 2026-12-14): the prosthesis part is settled on the impression day — until the prosthesis visits start, «مغایرت» is measured on the
   surgery part only (its share of the plan total, as getStepPaymentShortfall, plus an open surgery cost difference); after that on the whole balance */
function hasProsthesisStarted(o) { const pr = parseJsonOr(o && o.pros, null); return !!(pr && typeof pr === 'object' && ((Array.isArray(pr.sess) && pr.sess.length) || (Array.isArray(pr.log) && pr.log.length) || pr.lastSess)); }
function getSettlementRemainder(o, b) { try { if (hasProsthesisStarted(o)) return Number(b.rest) || 0; const d = parseJsonOr(o.data, {}) || {}, pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  const pS = pt ? Math.max(0, Number(pt.S) || 0) : 0, pP = pt ? Math.max(0, Number(pt.P) || 0) : 0; if (!pt || !(pS + pP > 0) || !pP || !T) return Number(b.rest) || 0;
  const S = Math.round(pS * T / (pS + pP)), r = S + (Number(b.diff) || 0) - (Number(b.waived) || 0) - (Number(b.hlBack) || 0) - (Number(b.paid) || 0) - (Number(b.wait) || 0); return r < 0 ? Math.min(0, Number(b.rest) || 0) : r; /* paid ahead for the prosthesis is no «اضافه» */ } catch (e) { return Number(b.rest) || 0; } }

const RCM_MIN = 100000;

/* (4) the badge on reception cards: owed now (discharge gate after surgery; the whole rest after the prosthesis is done) or credit */
/* td2 #7 / #9 (owner, 2026-12-17): one «owed now» for every place (badges on the cards of reception, the consultant, the accountant and the manager, the
   patient file header): credit c, or debt d = after surgery the whole surgery part (option 3 too: its agreed % only lets the patient go to surgery /
   be discharged, the rest is still owed) plus an open surgery cost difference, after the prosthesis is done the whole rest; before surgery only an
   option-3 plan that has reached its % shows the rest of its surgery part (other plans show it as «پرداخت پارت جراحی کامل نیست» on the booking card) */
/* td3 #12 / #14 (owner, 2026-12-20): the same answer, split by what each amount is for (d = owed now, why = its parts; later = owed later, each with
   when it is due — never shown as plain debt): after a surgery session the cost of the session(s) done is owed now and the rest of the surgery part
   waits «برای جلسه‌ی بعد»; option 3 («۷۰٪ نقد») owes its % of the surgery part, the remaining % waits until the uncovering / impression day; the
   prosthesis part waits until the prosthesis is delivered; after the delivery everything is owed now. */
async function calculateDebtOrCredit(db, o, b) {
  b = b || await loadPatientBalance(db, o); const c = Math.max(0, Number(b.credit) || 0);
  if (c > 0) return { d: 0, c, why: [], later: [] };
  if (b.hold || b.lost || !(Number(b.rest) > 0)) return { d: 0, c: 0, why: [], later: [] };
  return owedNowAndLater(db, o, b);
}
const DEBT_REASON_LABELS = { surg: 'پارت جراحی', ses: 'هزینه‌ی جلسه‌ی جراحی انجام‌شده', diff: 'اختلاف هزینه‌ی جراحی', all: 'مانده‌ی پرونده',
  redel: 'تحویل مجدد روکش نهایی', pre: 'پارت جراحی — پیش از جراحی', next: 'برای جلسه‌ی بعد جراحی', pros: 'پارت پروتز — تا تحویل پروتز', rest: 'مانده‌ی پرونده — تا تحویل پروتز' };
const getRemainingSurgeryPartLabel = pct => String(Math.max(0, 100 - pct)).replace(/\d/g, c => '۰۱۲۳۴۵۶۷۸۹'[c]) + '٪ پارت جراحی — تا روز آنکاوری/قالب‌گیری';
/* option 3: the remaining % of the surgery part is due once the patient comes for the uncovering or the impression (an appointment today or
   done, an uncovering recorded, or the prosthesis started) */
async function surgeryRestDueNow(db, o) {
  const pr = parseJsonOr(o.pros, null) || {};
  if (isProsthesisInProgress(pr) || pr.stage === 'done' || (pr.unc && typeof pr.unc === 'object' && Object.keys(pr.unc).length)) return true;
  return !!(await db.prepare("SELECT id FROM appts WHERE plan=? AND kind IN ('uncover','impr') AND st IN ('set','done') AND day<=? LIMIT 1").bind(o.id, tehranDay()).first());
}
async function owedNowAndLater(db, o, b) {
  const rest = Math.max(0, Number(b.rest) || 0), pr = parseJsonOr(o.pros, null) || {};
  /* a typed second delivery (b.sesOwed) is owed the day it is recorded and named for what it is: one amount of its own, counted once — the payments
     fill what the plan owes now first, then the second delivery, then what waits (the rest of the surgery part, the prosthesis part) */
  const redel = { a: Math.max(0, Number(b.sesOwed) || 0), k: 'redel', now: 1, t: DEBT_REASON_LABELS.redel }, x2 = Math.min(rest, redel.a);
  if (pr.stage === 'done') return { d: rest, c: 0, why: (rest - x2 > 0 ? [{ a: rest - x2, t: DEBT_REASON_LABELS.all, k: 'all' }] : []).concat(x2 > 0 ? [{ a: x2, t: DEBT_REASON_LABELS.redel, k: 'redel' }] : []), later: [] };
  const d = parseJsonOr(o.data, {}) || {}, sg = parseJsonOr(o.surg, {}) || {}, ses = Array.isArray(sg.sessions) ? sg.sessions.length : 0;
  /* the surgery part and what was paid for the plan, exactly as the payment gate reads them (getStepPaymentShortfall) */
  const bg = await loadPatientBalance(db, Object.assign({}, o, { _fx7gate: 'dis' })), pt = d.parts && typeof d.parts === 'object' ? d.parts : null, T = Math.max(0, Number(o.total) || 0);
  let S = pt ? Math.max(0, Number(pt.S) || 0) : T; if (pt && (Number(pt.S) || 0) + (Number(pt.P) || 0) > 0 && T) S = Math.round(S * T / ((Number(pt.S) || 0) + (Number(pt.P) || 0)));
  /* the gate keeps the money paid for a typed second delivery apart (bg.sesPaid); here that delivery is an amount of its own below, so the money counts */
  const got = Math.max(0, bg.paid + (Number(bg.sesPaid) || 0) + bg.wait - (d.arc && d.fx4c && d.arc.vt != null ? Math.min(bg.arcOk, Number(d.arc.vt) || 0) : 0));
  const o3 = isPartialCashOption(d) && !(await surgeryRestDueNow(db, o)), pct = getRequiredCashPercent(d), cap = o3 ? Math.min(S, roundPlanAmount(d.pay, S * pct / 100, 1e5)) : S, O3 = getRemainingSurgeryPartLabel(pct);
  const dw = (Number(bg.diff) || 0) - (Number(bg.waived) || 0) - (Number(bg.hlBack) || 0) /* returned healings are not owed */, L = [], add = (a, k, now, t) => { if (a > 0) L.push({ a: Math.round(a), k, now, t: t || DEBT_REASON_LABELS[k] }); };
  const done = surgeryDoneCost(o, S);
  if (!b.treated) { add(cap, 'pre', 0); if (o3) add(S - cap, 'o3', 0, O3); }
  else if (done !== null) { const Ss = S + sumPendingOtherServices(sg);
    if (o3) { add(Math.min(done, cap), 'ses', 1); add(cap - done, 'next', 0); add(Ss - Math.max(cap, Math.min(done, cap)), 'o3', 0, O3); }
    else { add(done, 'ses', 1); add(Ss - done, 'next', 0); } }
  else { const E = Math.max(0, S + dw);
    if (o3) { const base = Math.min(E, cap), x = dw > 0 ? dw : 0; add(base, 'surg', 1); add(x, 'diff', 1); add(E - base - x, 'o3', 0, O3); }
    else { add(Math.min(E, S), 'surg', 1); add(E - S, 'diff', 1); } }
  /* payments fill the amounts in their order (what is owed now first: the plan's amounts, then a typed second delivery) */
  let left = got, sr = 0; for (const x of L.filter(x => x.now).concat(redel.a > 0 ? [redel] : [], L.filter(x => !x.now))) { const p = Math.min(left, x.a); left -= p; x.a -= p; sr += x.a; }
  let now = L.filter(x => x.now && x.a > 0), dn = Math.min(rest, now.reduce((s, x) => s + x.a, 0)); const later = L.filter(x => !x.now && x.a > 0), xn = Math.min(rest - dn, redel.a);
  if (dn > 0 && dn <= 1e6 && b.treated && !d.fx6b) { dn = 0; now = []; } /* fix6b A2 (as the gate): a plan confirmed before fix6b — a rounding gap of up to 1,000,000 toman is not owed */
  const pr2 = Math.max(0, rest - Math.min(rest, sr)); if (pr2 > 0) later.push({ a: pr2, k: 'pros', t: pt && Number(pt.P) > 0 ? DEBT_REASON_LABELS.pros : DEBT_REASON_LABELS.rest });
  return { d: dn + xn, c: 0, why: now.map(x => ({ a: x.a, t: x.t, k: x.k })).concat(xn > 0 ? [{ a: xn, t: DEBT_REASON_LABELS.redel, k: 'redel' }] : []), later: later.map(x => ({ a: x.a, t: x.t, k: x.k })) };
}
let RECEPTION_BADGE_CACHE = { v: '', m: null };
async function loadBalanceBadges(db, ids) {
  const M = {}, R = {};
  for (let i = 0; i < ids.length; i += 90) { const part = ids.slice(i, i + 90), q = part.map(() => '?').join(',');
    const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans WHERE id IN (${q})`).bind(...part),
      db.prepare(`SELECT plan, kind, amount, st FROM pays WHERE plan IN (${q}) AND st<>'del'`).bind(...part), db.prepare(`SELECT plan, amount, st FROM refunds WHERE plan IN (${q})`).bind(...part)]);
    pl.results.forEach(o => { o._money = [{ results: [] }, { results: [] }]; R[o.id] = o; }); [pa, rf].forEach((x, k) => x.results.forEach(p => { if (R[p.plan]) R[p.plan]._money[k].results.push(p); })); }
  for (const id of ids) {
    try { const o = R[id]; if (!o) continue; const w = await calculateDebtOrCredit(db, o);
      /* td3 #14: the badge says what the debt is for (w); an amount waiting for the next surgery session or the uncovering day is its own badge (l), never «بدهکار» */
      const n = (w.later || []).filter(x => x.k === 'next' || x.k === 'o3'), l = n.reduce((s, x) => s + x.a, 0);
      if (w.c >= RCM_MIN) M[id] = { c: w.c }; else if (w.d >= RCM_MIN) M[id] = { d: w.d, w: (w.why || []).map(x => x.t).join(' + ') };
      if (l >= RCM_MIN && !(w.c >= RCM_MIN)) M[id] = Object.assign(M[id] || {}, { l, lw: n.map(x => x.t).join(' + ') }); } catch (e) { }
  }
  return M;
}
/* td2 #9: the same badge on the cartables of the consultant, the accountant and the manager (cache of its own per role) */
const ROLE_BADGE_CACHE = {};
