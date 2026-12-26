/* the surplus of the surgery money: what was received for the surgery and is more than the surgery costs now */
/* owner, 2026-12-26: when the surgery has been done and its money is more than it costs now, because of the cash discount (given before or after it) or because less work was done than
   planned, the surplus is the patient's credit, given back or moved to another file also while the prosthesis part is still to come; the prosthesis part is then asked for in full.
   Not a credit: money paid ahead for the prosthesis, a difference settled with «از مانده کم شود» (sg.settledKept), and the work of an unfinished surgery that is still to be done. */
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
/* «نقدی کامل» recorded before the surgery: the part of the discount that was already paid at that time, less what was given back of it before the surgery. Money above the undiscounted
   surgery part, and money that came after the discount, was not paid for the surgery */
function discountPaidBeforeSurgery(o, d, S0, pays, rfs, t0) {
  const pay = d.pay || {}, was = parseWholeNumber(pay.m50o && pay.m50o.t), off = was - (Number(o.total) || 0), at = String(pay.m50At || '');
  if (!(was > 0 && off > 0 && at && at < t0) || off > (S0 + off) * (Number(toEnglishDigits(String(pay.disc == null ? '' : pay.disc)).replace(/[^\d.]/g, '')) || 5) / 100 + 1e6) return 0;
  const had = sumAmounts(pays.filter(p => p.part !== 'p' && isMoneyInHand(p) && isBeforeSurgery(p, at))) - paperCourseMoney(d, { arcOk: sumAmounts(pays.filter(p => p.kind === 'arc' && p.st === 'ok')) });
  const between = x => String(x.at || '') >= at && String(x.at || '') < t0, back = sumAmounts((rfs || []).filter(r => isLiveRefund(r) && between(r))) - sumAmounts(pays.filter(p => p.st === 'ok' && isCreditMovedOut(p) && between(p)));
  return Math.max(0, Math.min(off, had - S0) - back);
}
/* how much less the surgery work costs than the plan, and what of it reception settled with «از مانده کم شود» (settledKept; a settlement recorded without it: all but its refund) */
function surgeryWorkFall(o, sg, r) {
  const dP = calculatePartCosts(o, r).dP, fall = sg.finished ? Math.max(0, dP - (Number(sg.diff) || 0)) : 0, settled = Number(sg.settledDiff) || 0;
  const kept = sg.settledKept != null ? Math.min(Math.max(0, Number(sg.settledKept) || 0), Math.max(0, dP - settled)) : settled < 0 ? Math.max(0, -settled - (Number((sg.refund || {}).amount) || 0)) : 0;
  return { fall, kept: Math.min(fall, kept) };
}
/* the credit of the surgery money: { all, cash, red, spent } or null when the surgery has not begun. all: with the cheques in hand, cash: only what was received; both are less than 0 when more
   was given back than the surplus is now. red: by how much the surgery cost fell, spent: what was given back or moved since, moved: any money went in or out since the cost fell */
function surgerySurplus(o, r, pays, rfs) {
  const d = readPlanJson(o.data), sg = readPlanJson(o.surg), t0 = siteSurgeryTime(sg);
  if (!t0 || !r.treated || r.hold || r.lost || (sg.arc && !d.fx4c)) return null;
  if (d.fx4chg && d.ctot != null && resolveAcceptedTotal(d, o._j1ev) !== (Number(o.total) || 0)) return null; /* a change of the plan that is not accepted yet: its parts are not what the patient owes */
  const C = calculatePartCosts(o, r), arc = paperCourseMoney(d, r), W = surgeryWorkFall(o, sg, r), L = (pays || []).filter(p => p.part !== 'p' && isMoneyInHand(p)), before = x => isBeforeSurgery(x, t0);
  const D = discountPaidBeforeSurgery(o, d, C.S0, pays || [], rfs, t0), R = (rfs || []).filter(isLiveRefund), backBefore = sumAmounts(R.filter(before));
  const ahead = Math.max(0, sumAmounts(L.filter(before)) - backBefore - arc - C.S0 - D); /* paid ahead for the prosthesis */
  /* what left the file since the surgery: refunds, transfers, and a joint payment divided again in favour of the other file */
  const again = L.filter(p => /^js-/.test(String(p.id || '')) && !before(p)), gave = sumAmounts(again) < 0, out = L.filter(p => !before(p) && isCreditMovedOut(p)).concat(gave ? again : []);
  const spent = sumAmounts(R.filter(x => !before(x))) - sumAmounts(out), T = R.filter(x => !before(x)).concat(out).map(x => String(x.at || '')).sort()[0];
  const forDifference = new Set(Array.isArray(sg.diffPays) ? sg.diffPays : []), isSettled = p => /^st-/.test(String(p.id || '')) || forDifference.has(String(p.id || ''));
  const mine = L.filter(p => !out.includes(p)), had = t => sumAmounts(mine.filter(p => isBeforeSurgery(p, t) || isSettled(p))) - backBefore - arc - ahead;
  /* each fall of the cost makes a surplus only of the money that was there by then: what is paid later above the cost is for the prosthesis */
  const c = sg.m52d && typeof sg.m52d === 'object' ? sg.m52d : {}, amt = Number(c.amt) || 0, at = String(c.at || ''), workAt = surgeryCostChangedAt(sg) || '', less = W.fall - W.kept;
  /* a discount that was there before the work became less was then of more work: that much of the fall is the discount's own */
  const more = at && at < workAt ? Math.min(less, Math.round(less * (Number(c.pct) || 5) / 100), Number(c.top) > 0 ? Math.max(0, Number(c.top) - amt) : Infinity) : 0;
  const falls = [{ a: less - more, at: workAt }, { a: amt + more, at }].filter(x => x.a > 0).sort((x, y) => x.at < y.at ? -1 : 1);
  let later = falls.reduce((s, x) => s + x.a, 0), E = D; const red = D + later;
  for (const x of falls) { later -= x.a; E += Math.max(0, Math.min(x.a, had(x.at) - C.S - later - E)); }
  /* what was given back and asked for again (the cost rose, its difference was paid) can become a surplus again */
  const left = Math.max(0, spent - (T ? sumAmounts(mine.filter(p => isSettled(p) && String(p.at || '') > T)) : 0));
  const U = had('~') - C.S - (Number(r.othOpen) || 0) - (Number(r.xtra) || 0), wait = Math.max(0, sumAmounts(mine.filter(p => p.st === 'wait')) - ahead), of = u => Math.min(Math.min(E, Math.max(0, u)) - left, u - spent);
  const moved = spent > 0 || r.gotP > 0 || had('~') > had(falls.length ? falls[falls.length - 1].at : t0);
  return { moved, all: of(U), cash: Math.min(of(U - wait), r.paid - r.rfOpen), red, spent };
}
/* the credit of the file and what is still owed beside it. credit / creditW: money received / cheques in hand; net: the credit in money, less than 0 when it is short; rfHeld: the part of the open
   refunds the file's money covers; owed: what the patient still pays while his credit stays his. At every step owed - credit - creditW - rfHeld = rest, the balance of the whole file */
function addCreditAndOwed(o, r, pays, rfs) {
  const s = surgerySurplus(o, r, pays, rfs), whole = -r.rest - r.rfOpen, one = (s && s.moved && whole === 0) || isPlanProsthesisDelivered(o), cap = v => one ? Math.min(0, v) : v; /* one balance: the prosthesis was paid less the credit, or only the rest of the credit was given back, to exactly the cost of the file; or the prosthesis is delivered and everything is owed */
  if (s) { r.fallen = s.red; r.givenBack = s.spent; }
  const own = r.paid - r.total - r.rfOpen; r.net = s ? Math.max(own, cap(s.cash)) : own;
  const all = Math.max(whole, s ? cap(s.all) : -Infinity, r.net);
  r.credit = r.hold ? 0 : Math.max(0, r.net); r.creditW = r.hold || r.lost ? 0 : Math.max(0, all - r.credit);
  r.rfHeld = r.hold ? 0 : Math.max(0, Math.min(r.rfOpen, r.rfOpen + all)); r.owed = Math.max(0, r.rest + r.credit + r.creditW + r.rfHeld);
}
/* nothing is left to collect: the money of the file, less what is to be given back to him, covers its cost */
const isFileCovered = b => !((Number(b.rest) || 0) + (Number(b.rfHeld) || 0) > 0);
/* the settlement of a surgery difference (open): of a lower cost, what is not given back (refund) is taken off what the patient still owes and is no credit (sg.settledKept). Called with sg as it
   was before the settlement */
async function keepSurgeryFall(db, o, sg, open, refund) {
  const o1 = Object.assign({}, o, { surg: JSON.stringify(sg) }), b = await loadPatientBalance(db, o1), W = surgeryWorkFall(o1, sg, b); if (!(W.fall > 0)) { delete sg.settledKept; return; }
  const free = Math.max(0, (Number(b.fallen) || 0) - (Number(b.givenBack) || 0) - refund);
  sg.settledKept = W.kept + (open < 0 ? Math.max(0, Math.min(W.fall - W.kept - refund, free)) : 0);
}
