/* the surplus of the surgery money: what was received for the surgery and is more than the surgery costs now */
/* owner, 2026-12-26: when the surgery has been done and its money is more than it costs now, because of the cash discount (given before or after it) or because less work was done than
   planned, the surplus is the patient's credit, given back or moved to another file also while the prosthesis part is still to come; the prosthesis part is then asked for in full.
   Not a credit: money paid ahead for the prosthesis, a difference settled with «از مانده کم شود» (sg.creditKept), and the work of an unfinished surgery that is still to be done. */
const isMoneyInHand = p => p.st === 'ok' || (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr'));
const sumAmounts = L => L.reduce((s, x) => s + (Number(x.amount) || 0), 0);
/* the first session done on the site, in a paper file too ('' before it) */
function siteSurgeryTime(sg) { const s = (Array.isArray(sg.sessions) ? sg.sessions : []).find(x => x && !x.arc); return s ? String(s.savedAt || s.at || '') : ''; }
/* a column of the plan, still a text or read already (the lists of many files) */
const readPlanJson = x => (typeof x === 'string' ? parseJsonOr(x, {}) : x) || {};
/* the prosthesis of the plan is delivered; in a paper file with a new plan «تحویل شد» of the paper course is not that of the new plan */
function isPlanProsthesisDelivered(o) {
  const pr = parseJsonOr(o.pros, null) || {}, d = readPlanJson(o.data); if (pr.stage !== 'done') return false; if (!d.fx4c || !pr.arc) return true;
  const t0 = siteSurgeryTime(readPlanJson(o.surg)); return !t0 || (Array.isArray(pr.log) ? pr.log : []).some(x => x && x.k === 'done' && String(x.at || '') > t0);
}
/* refunds that still count, and transfers of the file's credit to another one */
const isLiveRefund = r => r.st === 'open' || r.st === 'paid';
const isCreditMovedOut = p => p.kind === 'tr' && /^cm-/.test(String(p.id || '')) && Number(p.amount) < 0;
/* money in hand for the surgery part (the money of a paper course is of that course) */
const surgeryMoneyInHand = (d, pays) => sumAmounts(pays.filter(p => p.part !== 'p' && isMoneyInHand(p))) - paperCourseMoney(d, { arcOk: sumAmounts(pays.filter(p => p.kind === 'arc' && p.st === 'ok')) });
/* the cash discount is given before the surgery (off: how much the surgery part costs less, S: what it costs now): what of it was paid already is kept in the plan (data.discPaid), so the
   payments can be corrected afterwards without losing it. 0 = nothing */
async function discountPaidNow(db, o, d, S, off) {
  if (!(off > 0)) return 0;
  const [p, r] = await db.batch([db.prepare("SELECT id, kind, amount, st, part FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st FROM refunds WHERE plan=?').bind(o.id)]);
  return Math.max(0, Math.min(off, surgeryMoneyInHand(d, p.results) - sumAmounts(r.results.filter(isLiveRefund)) - S));
}
/* a consultant confirms an agreed plan (o0, its data d0) again before the surgery, now with the surgery part in cash and the discount: → data.discPaid of the new plan d, or null. Any other change
   of the plan in the same confirm is not the discount: at most the percent of it counts */
async function discountPaidAtConfirm(db, o0, d0, d, total) {
  if (!isCashDiscountActive(d, total)) return null; const T0 = Number(o0.total) || 0;
  if (isCashDiscountActive(d0, T0)) return d0.discPaid || null; if (d0.fx4chg) return null;
  const S = calculatePartCosts({ total, data: d, surg: {} }, {}).S0, was = calculatePartCosts({ total: T0, data: d0, surg: {} }, {}).S0, pct = getCashDiscountPercent(d.pay);
  const a = pct > 0 && pct < 100 ? await discountPaidNow(db, o0, d0, S, Math.min(was - S, Math.ceil(S * pct / (100 - pct)))) : 0; return a > 0 ? { a, at: nowIso() } : null;
}
/* the discount recorded before the surgery: the part of it that was already paid at that time, less what was given back of it before the surgery. Money above the undiscounted
   surgery part, and money that came after the discount, was not paid for the surgery. A plan without discPaid («نقدی کامل» of an earlier version): told by the time of the payments */
function discountPaidBeforeSurgery(o, d, S0, pays, rfs, t0) {
  const pay = d.pay || {}, was = parseWholeNumber(pay.m50o && pay.m50o.t), P = d.discPaid && typeof d.discPaid === 'object' ? d.discPaid : null, off = P ? Number(P.a) || 0 : was - (Number(o.total) || 0), at = String((P ? P.at : pay.m50At) || '');
  if (!(off > 0 && at && at < t0) || !P && (!(was > 0) || off > (S0 + off) * (Number(toEnglishDigits(String(pay.disc == null ? '' : pay.disc)).replace(/[^\d.]/g, '')) || 5) / 100 + 1e6)) return 0;
  const had = surgeryMoneyInHand(d, pays.filter(p => p.kind === 'arc' || isBeforeSurgery(p, P ? t0 : at)));
  const between = x => String(x.at || '') >= at && String(x.at || '') < t0, back = sumAmounts((rfs || []).filter(r => isLiveRefund(r) && between(r))) - sumAmounts(pays.filter(p => p.st === 'ok' && isCreditMovedOut(p) && between(p)));
  return Math.max(0, Math.min(off, had - S0) - back);
}
/* how much less the surgery work costs than the plan, and what of it was settled with «از مانده کم شود» before the surplus was kept in the file (all but its refund) */
function surgeryWorkFall(o, sg, r) {
  const fall = sg.finished ? Math.max(0, calculatePartCosts(o, r).dP - (Number(sg.diff) || 0)) : 0, settled = Number(sg.settledDiff) || 0;
  return { fall, kept: Math.min(fall, settled < 0 ? Math.max(0, -settled - (Number((sg.refund || {}).amount) || 0)) : 0) };
}
/* when the surgery cost fell, the latest first: { at, a: by how much } of every correction (sg.fixl) and recount that made it less and was not taken back by a higher cost after it, then the end of the
   surgery (Infinity: all the rest). A session saved again as it is moves nothing; its save the same day writes the end anew, so the end is then the time the session was first saved */
function surgeryCostFalls(sg) {
  const S = Array.isArray(sg.sessions) ? sg.sessions : [], z = S[S.length - 1] || {}, end = String((z.edited && z.savedAt) || sg.finishedAt || ''), ac = sg.fx4ac || {}, N = Number; let up = 0;
  const L = (Array.isArray(sg.fixl) ? sg.fixl : []).map(y => ({ at: String(y.at || ''), a: (N(y.p) || 0) - (N(y.x) || 0) })).concat(ac.at ? [{ at: String(ac.at), a: (N(ac.from) || 0) - (N(ac.to) || 0) }] : []).filter(y => y.a && y.at > end).sort((x, y) => x.at < y.at ? 1 : -1);
  return L.map(y => { if (y.a < 0) { up -= y.a; return { a: 0 }; } const v = Math.min(up, y.a); up -= v; return { at: y.at, a: y.a - v }; }).filter(y => y.a > 0).concat({ at: end, a: Infinity });
}
/* a lower cost that a confirmed plan took into its total before the surplus was kept in the file (sg.fx6z), without what was settled of it */
const fallInsidePlan = sg => sg.fx6z && !sg.finished ? 0 : Math.max(0, (Number((sg.fx6z || {}).settled) || 0) - (Number((sg.fx6z || {}).from) || 0));
/* the surplus as it was when the surgery cost last changed (sg.surplus, storeSurgerySurplus; o._surplus: just before the request):
   s = the surgery cost, e = the surplus of the surgery money then (less than 0: more was given back), b = money paid ahead that a higher cost uses for now, p = given back or moved, k = settled with
   «از مانده کم شود» (sg.creditKept), m = the money of the surgery part when it began, s0 = the surgery part it was paid for, h = what was paid ahead for the prosthesis before it;
   for a payment put right afterwards (correctSurplusMoney): f = the part of the falls that was not paid, so not a surplus, at = when the first of them came (none: the last change of the cost),
   x = the money above the cost at the last change of the cost */
const storedSurplus = (o, sg) => o._surplus || (sg.surplus && typeof sg.surplus === 'object' ? sg.surplus : null);
/* the surgery part that the money before the surgery was paid for */
const surgeryPartPaidFor = (o, d, sg, S0, pays, rfs, t0) => { const z = storedSurplus(o, sg); return z ? Math.max(S0, Number(z.s0) || 0) : S0 + (t0 ? discountPaidBeforeSurgery(o, d, S0, pays || [], rfs, t0) + fallInsidePlan(sg) : 0); };
/* the money that came before the surgery above the surgery part S1 it was paid for; with a kept surplus, whatever happened to the payments since (money: of the surgery part now, with what was moved to another file) */
const paidAheadBefore = (o, sg, S1, before, money) => { const z = storedSurplus(o, sg); return Math.max(0, z ? Math.min((Number(z.h) || 0) - (S1 - (Number(z.s0) || 0)), money - S1) : before - S1); };
/* the surplus after a change: x = { s, p, k } now, X = the money of the surgery part above its cost now, less p. A lower cost first frees the money paid ahead that the higher cost used, the rest
   is a surplus as far as it was paid; a higher cost takes the surplus first, then money paid ahead. A payment never changes it here, so a payment recorded again does not lose it */
function moveSurplus(z, x, X) {
  const more = Math.max(0, x.p - z.p), back = Math.max(0, z.p - x.p), kept = Math.max(0, x.k - z.k), fall = z.s - x.s; let e = z.e, b = z.b, f = z.f, at = z.at, left = X + more - back - fall; /* left: above the cost, before the change */
  const comes = a => { const own = Math.max(0, e), v = Math.min(a, Math.max(0, left + a - Math.max(left, own))), free = Math.min(b, v); left += a; b -= free; e += v - free; return a - v; }; /* a debt takes it first */
  if (back) comes(back); /* a refund cancelled, a transfer undone */
  if (fall > 0) { const unpaid = comes(fall); if (!f) at = nowIso(); f += unpaid; }
  if (fall < 0) { f = Math.min(f, Math.max(0, Math.max(0, e) + f + fall)); if (!f) at = nowIso(); const own = Math.max(0, e), v = Math.min(-fall, own); b += Math.min(-fall - v, Math.max(0, left - own)); e -= v; }
  e -= Math.min(kept, Math.max(0, e));
  return Object.assign({}, z, x, { e: Math.max(Math.min(0, e), e - more), b, f, at, x: fall ? X : z.x - more + back }); /* more given back than the surplus was of the credit of the whole file */
}
/* the payments of the file were put right (was, now: its rows before and after the request; z: the surplus): an amount or a part corrected, a payment recorded late with its real day, or one voided or
   bounced before the cost fell and recorded again with the same amount after it (recordedAgain). What the money at the time of the fall (z.at) really was decides, as if it had been recorded so from the start: more of
   it makes the unpaid part of the falls a surplus, once the debt is paid; less of it takes the surplus back. A payment only voided or bounced after the fall, or moved to a later day, changes nothing;
   when another one is entered on the day of the fall, or gets that day or an earlier one, it takes the place of the voided one (z.v: { voided: the payment that took its place }) */
function correctSurplusMoney(z, was, now) {
  const inPart = p => p.part !== 'p' && isMoneyInHand(p) ? Number(p.amount) || 0 : 0, v = Object.assign({}, z.v), old = p => String(p.at || '') < z.at || Object.values(v).includes(p.id), W = new Map(was.map(p => [p.id, p])); let { e, f, x, h, m } = z;
  const amount = p => Number(p.amount) || 0, upd = p => String(p.upd || '');
  /* a lost payment (bounced before the fall; or voided before it, at most a day before q came) that no other payment of the same amount took the place of yet. Voided while another one of the same
     amount was there: it was recorded twice, nothing was lost */
  const recordedAgain = q => { const S = was.filter(p => p.part !== 'p' && amount(p) === amount(q)), twice = p => S.some(y => y !== p && isMoneyInHand(y) && String(y.at || '') < upd(p));
    const L = S.filter(p => old(p) && upd(p) < z.at && (p.st === 'bounce' || p.st === 'del' && Date.parse(q.at) - Date.parse(upd(p)) <= 864e5 && !twice(p))), t = L.map(upd).sort()[0]; return L.length > S.filter(p => String(p.at || '') > t).length; };
  /* the payment voided after the fall whose place q takes: the same amount first, else the last one voided; not one that is there again with a later day */
  const byFall = p => old(p) || tehranDay(p.at) <= tehranDay(z.at);
  const placeOf = q => { const L = now.filter(p => p.st === 'del' && p.part !== 'p' && old(p) && upd(p) >= z.at && !v[p.id] && !now.some(y => y !== q && inPart(y) === amount(p) && !old(y))).sort((a, b) => upd(a) < upd(b) ? 1 : -1); return L.find(p => amount(p) === amount(q)) || L[0]; };
  for (const q of now) { const p = W.get(q.id); let d = 0;
    if (!p) d = inPart(q) > 0 && q.kind !== 'tr' && (old(q) || recordedAgain(q)) ? inPart(q) : 0;
    else if (isMoneyInHand(q) && (isMoneyInHand(p) || String(p.upd || '') < z.at)) d = (old(p) || old(q) ? inPart(q) : 0) - (old(p) ? inPart(p) : 0);
    if (inPart(q) > 0 && !(p && byFall(p)) && byFall(q)) { const gone = placeOf(q); if (gone) { d = inPart(q) - amount(gone); v[gone.id] = q.id; } }
    if (d > 0) { const a = Math.min(f, Math.max(0, x + d) - Math.max(0, x)); e += a; f -= a; }
    if (d < 0) { const a = Math.min(h, -d); h -= a; m -= a; d += a; const b = Math.max(0, e - Math.max(0, x + d)); e -= b; f += b; } /* money paid ahead goes first */
    x += d; m += d; }
  return Object.assign({}, z, { e, f, x, h, m }, Object.keys(v).length ? { v } : {});
}
/* when the cash discount of a surgery was first given (→ { file: time }), for files whose surplus is not kept yet: given again after it was taken off, sg.m52d has only the last time */
const needsFirstDiscountTime = surg => { const s = typeof surg === 'string' ? surg : JSON.stringify(surg || {}); return s.includes('"m52d":{') && !s.includes('"surplus":{'); };
async function loadFirstDiscountTimes(db, ids) {
  const { results } = await db.prepare("SELECT plan, MIN(at) at FROM events WHERE kind='m52SurgDisc' AND title='تخفیف نقدی پارت جراحی' AND plan IN (SELECT value FROM json_each(?)) GROUP BY plan").bind(JSON.stringify(ids)).all();
  return Object.fromEntries(results.map(x => [x.plan, x.at]));
}
/* the credit of the surgery money: { all, cash, state, moved } or null when the surgery has not begun. all: with the cheques in hand, cash: only what was received; both are less than 0 when more
   was given back than the surplus is now. state: the surplus now (moveSurplus), moved: any money went in or out since */
function surgerySurplus(o, r, pays, rfs) {
  const d = readPlanJson(o.data), sg = readPlanJson(o.surg), t0 = siteSurgeryTime(sg);
  if (!t0 || !r.treated || r.hold || r.lost || (sg.arc && !d.fx4c)) return null;
  if (d.fx4chg && d.ctot != null && resolveAcceptedTotal(d, o._j1ev) !== (Number(o.total) || 0)) return null; /* a change of the plan that is not accepted yet: its parts are not what the patient owes */
  const C = calculatePartCosts(o, r), L = (pays || []).filter(p => p.part !== 'p' && isMoneyInHand(p)), before = x => isBeforeSurgery(x, t0), R = (rfs || []).filter(isLiveRefund);
  const own = sumAmounts(R.filter(before)) + paperCourseMoney(d, r), s0 = surgeryPartPaidFor(o, d, sg, C.S0, pays, rfs, t0), ahead = paidAheadBefore(o, sg, s0, sumAmounts(L.filter(before)) - own, sumAmounts(L.filter(p => !isCreditMovedOut(p))) - own); /* paid ahead for the prosthesis */
  /* what left the file since the surgery: refunds, transfers, and a joint payment divided again in favour of the other file */
  const again = L.filter(p => /^js-/.test(String(p.id || '')) && !before(p)), gave = sumAmounts(again) < 0, out = L.filter(p => !before(p) && isCreditMovedOut(p)).concat(gave ? again : []);
  const spent = sumAmounts(R.filter(x => !before(x))) - sumAmounts(out), mine = L.filter(p => !out.includes(p)), M = sumAmounts(mine), X = M - own - ahead - C.S - spent, now = { s: C.S, p: spent, k: Number(sg.creditKept) || 0 };
  const z = storedSurplus(o, sg), state = z ? moveSurplus(z, now, X) : Object.assign({ b: 0, s0, h: ahead }, now, firstSurplus());
  const U = X - (Number(r.othOpen) || 0) - (Number(r.xtra) || 0), wait = Math.max(0, sumAmounts(mine.filter(p => p.st === 'wait')) - ahead);
  return { moved: spent > 0 || r.gotP > 0 || M > state.m, all: Math.min(state.e, U), cash: Math.min(state.e, U - wait, r.paid - r.rfOpen), state };
  /* a surgery without a kept surplus: right after its first session, or recorded by an earlier version. Each fall of the cost makes a surplus only of the money that was there by then: what is paid
     later above the cost is for the prosthesis */
  function firstSurplus() {
    const c = sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : {}, amt = Number(c.amt) || 0, at = [o._discountAt, c.at].map(t => String(t || '')).filter(Boolean).sort()[0] || '', falls0 = surgeryCostFalls(sg), workAt = falls0[0].at, W = surgeryWorkFall(o, sg, r), less = W.fall - W.kept;
    const forDifference = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), isSettled = p => /^st-/.test(String(p.id || '')) || forDifference.has(String(p.id || '')), money = t => sumAmounts(mine.filter(p => isBeforeSurgery(p, t) || isSettled(p)));
    const T = R.filter(x => !before(x)).concat(out).map(x => String(x.at || '')).sort()[0], diff = Number(sg.diff) || 0;
    /* a discount that was there before the work became less was then of more work: that much of the fall is the discount's own */
    const more = at && at < workAt ? Math.min(less, Math.round(less * (Number(c.pct) || 5) / 100), Number(c.top) > 0 ? Math.max(0, Number(c.top) - amt) : Infinity) : 0;
    /* also a difference that was settled for more than it is after a correction, and a lower cost that is inside the plan by now */
    const falls = [{ a: fallInsidePlan(sg), at: String((sg.fx6z || {}).at || '') }, ...shareOut(less - more + Math.max(0, (Number(sg.settledDiff) || 0) - Math.max(0, diff))), { a: amt + more, at }].filter(x => x.a > 0).sort((x, y) => x.at < y.at ? -1 : 1);
    let later = falls.reduce((s, x) => s + x.a, 0), e = Math.max(0, discountPaidBeforeSurgery(o, d, C.S0, pays || [], rfs, t0) - Math.max(0, diff - C.dP + (Number(r.healOpen) || 0)));
    let f = 0, since = '';
    for (const x of falls) { later -= x.a; const v = Math.max(0, Math.min(x.a, money(x.at) - own - ahead - C.S - later - e)); e += v; if (x.a > v) { f += x.a - v; since = since || x.at; } }
    const last = falls.length ? falls[falls.length - 1].at : t0, m = money(last);
    /* what was given back and asked for again (the cost rose, its difference was paid) can become a surplus again */
    return { f, at: since || last, x: m - own - ahead - C.S - spent, m, e: e - Math.max(0, spent - (T ? sumAmounts(mine.filter(p => isSettled(p) && String(p.at || '') > T)) : 0)) };
    /* the whole lower cost a over the times it came, the latest first */
    function shareOut(a) { const L = falls0.map(y => { const v = Math.min(a, y.a); a -= v; return { a: v, at: y.at }; }); return L; }
  }
}
/* the requests that can change the surgery cost of a file, or what of its surplus is given back or moved: the surplus is read before and kept after them (handleRequest), so it never depends on the
   time of a payment or of a second save */
const SURPLUS_ACTIONS = new Set(['surgSave', 'surgEdit', 'surgFix', 'surgCounts', 'surgDrop', 'surgStop', 'fx5SurgCancel', 'rcmRedo', 'uncFix', 'hlReturn', 'm52SurgDisc', 'settleDone', 'confirm', 'confirmForReferral', 'm54Close', 'fx4Refund', 'fx4RefundCancel', 'refundPay', 'creditMove']);
/* a payment recorded, voided, bounced or corrected: correctSurplusMoney says what it was at the time the cost fell; a surplus that is not kept yet (a surgery recorded by an earlier version) is kept first */
const PAYMENT_CHANGES = new Set(['payAdd', 'paySet', 'payEdit']);
const readPaymentRows = async (db, id) => (await db.prepare('SELECT id, kind, amount, st, part, at, upd FROM pays WHERE plan=?').bind(id).all()).results;
/* the file of such a request ('' = none) */
async function findSurplusFile(db, req) {
  const t = v => typeof v === 'string' && v.length <= 80 ? v : '';
  if (req.action === 'creditMove') return t(req.from) || String(((t(req.grp) && await db.prepare("SELECT plan FROM pays WHERE grp=? AND kind='tr' AND amount<0").bind(req.grp).first()) || {}).plan || '');
  if (req.action !== 'payAdd' && PAYMENT_CHANGES.has(req.action)) return String(((t(req.pid) && await db.prepare('SELECT plan FROM pays WHERE id=?').bind(req.pid).first()) || {}).plan || '');
  if (['fx4RefundCancel', 'refundPay'].includes(req.action)) return String(((t(req.rid) && await db.prepare('SELECT plan FROM refunds WHERE id=?').bind(req.rid).first()) || {}).plan || '');
  return t(req.id) || t(req.record && req.record.id);
}
async function readSurgerySurplus(db, req) {
  try { const paying = db && PAYMENT_CHANGES.has(req.action); if (!db || !paying && !SURPLUS_ACTIONS.has(req.action)) return null; const id = await findSurplusFile(db, req), o = id ? await getRow(db, id) : null; if (!o) return null;
    if (paying && !o.surg) return null;
    return { id, action: req.action, state: o.surg ? (await loadPatientBalance(db, o)).surplus || null : null, rows: paying ? await readPaymentRows(db, id) : null }; } catch (e) { console.error('surgery surplus before', e && e.message); return null; }
}
async function storeSurgerySurplus(db, was, out) {
  try { if (!was || !out || out.ok === false) return; const o = await getRow(db, was.id), sg = parseJsonOr(o && o.surg, null); if (!sg) return;
    if (!siteSurgeryTime(sg)) { if (sg.surplus) await db.prepare("UPDATE plans SET surg=json_remove(surg,'$.surplus','$.creditKept') WHERE id=? AND surg=?").bind(o.id, o.surg).run(); return; }
    if (was.state) o._surplus = was.state; let z = (await loadPatientBalance(db, o)).surplus; if (z && was.rows) z = correctSurplusMoney(z, was.rows, await readPaymentRows(db, o.id));
    if (z && was.action === 'settleDone') z = Object.assign({}, z, { f: 0 }); /* settled: what was not paid of the lower cost is no surplus later either */ if (!z || JSON.stringify(z) === JSON.stringify(sg.surplus)) return;
    await db.prepare("UPDATE plans SET surg=json_set(surg,'$.surplus',json(?)) WHERE id=? AND surg=?").bind(JSON.stringify(z), o.id, o.surg).run(); } catch (e) { console.error('surgery surplus', e && e.message); }
}
/* the credit of the file and what is still owed beside it. credit / creditW: money received / cheques in hand; net: the credit in money, less than 0 when it is short; rfHeld: the part of the open
   refunds the file's money covers; owed: what the patient still pays while his credit stays his. At every step owed - credit - creditW - rfHeld = rest, the balance of the whole file */
function addCreditAndOwed(o, r, pays, rfs) {
  const s = surgerySurplus(o, r, pays, rfs), whole = -r.rest - r.rfOpen, one = (s && s.moved && whole === 0) || isPlanProsthesisDelivered(o), cap = v => one ? Math.min(0, v) : v; /* one balance: the prosthesis was paid less the credit, or only the rest of the credit was given back, to exactly the cost of the file; or the prosthesis is delivered and everything is owed */
  if (s) r.surplus = s.state;
  const own = r.paid - r.total - r.rfOpen; r.net = s ? Math.max(own, cap(s.cash)) : own;
  const all = Math.max(whole, s ? cap(s.all) : -Infinity, r.net);
  r.credit = r.hold ? 0 : Math.max(0, r.net); r.creditW = r.hold || r.lost ? 0 : Math.max(0, all - r.credit);
  r.rfHeld = r.hold ? 0 : Math.max(0, Math.min(r.rfOpen, r.rfOpen + all)); r.owed = Math.max(0, r.rest + r.credit + r.creditW + r.rfHeld);
}
/* nothing is left to collect: the money of the file, less what is to be given back to him, covers its cost */
const isFileCovered = b => !((Number(b.rest) || 0) + (Number(b.rfHeld) || 0) > 0);
/* the settlement of a surgery difference (open): of a lower cost, what is not given back (refund) is taken off what the patient still owes and is no credit any more (sg.creditKept, the sum of all
   settlements). The credit of a discount stays. Called with sg as it was before the settlement */
async function keepSurgeryFall(db, o, sg, open, refund) {
  if (!(open < 0)) return; const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), b = await loadPatientBalance(db, o1), left = Math.max(0, Number((b.surplus || {}).e) || 0);
  const less = Math.max(surgeryWorkFall(o1, sg, b).fall, -open - Math.max(0, -calculatePartCosts(o1, b).dP)); /* cheaper crowns are of the prosthesis part */
  const keep = Math.min(left, less, -open) - refund; if (keep > 0) sg.creditKept = (Number(sg.creditKept) || 0) + keep;
}
