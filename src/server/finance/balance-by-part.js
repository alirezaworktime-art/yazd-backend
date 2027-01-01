/* the balance of a file in two parts: the surgery part, and the prosthesis part that is settled from the impression on */
/* owner, 2026-12-27: until the impression the clinic has nothing to do with the prosthesis part: it is no debt, and its price and its money are never inside a figure of the
   surgery part. From the day of the impression on it is due. visits: the appointments of loadDueVisits. An impression whose day passed without being done does not make it due */
function isImpressionDayReached(o, visits) {
  const pr = parseJsonOr(o && o.pros, null) || {}; if (pr.stage === 'done' || (isProsthesisInProgress(pr) && pr.stage !== 'impr')) return true;
  const td = tehranDay(); if ((visits || []).some(x => x.kind === 'impr' && (x.st === 'done' || x.day === td))) return true; /* done, or booked for today */
  if (Array.isArray(pr.log) && pr.log.length) { const path = getProsthesisPath(getProsthesisType(pr)), at = path.indexOf('impr'); if (at >= 0 && pr.log.some(x => x && path.indexOf(x.k) > at)) return true; }
  const pf = parseJsonOr(o && o.pref, null); return !!(pf && pf.day === td && !['chkp', 'check', 'rpr', 'pother', 'uncover'].includes(pf.kind)); /* sent to the prosthesis doctor today */
}
function isProsthesisPartDue(o, visits) {
  if (isImpressionDayReached(o, visits)) return true;
  const pt = (parseJsonOr(o && o.data, {}) || {}).parts; return !!(pt && typeof pt === 'object' && Number(pt.P) > 0 && !(Number(pt.S) > 0)); /* only a prosthesis: nothing comes before it */
}
/* { S, sGot, sRest, P, pGot, pRest, over, due }: cost, received (cheques in hand too) and rest of each part; S + P, sGot + pGot and sRest + pRest are the balance b exactly.
   Everything that is not of the prosthesis part (services outside the plan, a paper course) is with the surgery part, and so is every credit. over: surgery money above the surgery part, which
   the prosthesis part takes. A plan without parts (confirmed before they were stored) is one amount: S */
function splitBalanceByPart(o, b, due) {
  const total = Number(b.total) || 0, all = (Number(b.paid) || 0) + (Number(b.wait) || 0), P = b.lost ? 0 : Math.min(total, calculatePartCosts(o, b).P), S = total - P;
  const p = Math.min(P, Math.max(0, splitReceivedByPart(o, b).p)), over = Math.max(0, Math.min(P - p, all + (Number(b.short) || 0) /* owed with the surgery part */ - p - S)), pGot = p + over;
  return { S, sGot: all - pGot, sRest: S - (all - pGot), P, pGot, pRest: P - pGot, over, due: due ? 1 : 0 };
}
async function loadBalanceByPart(db, o, b) { return splitBalanceByPart(o, b || await loadPatientBalance(db, o), isProsthesisPartDue(o, await loadDueVisits(db, o))); }
/* what counts as the patient's debt: without the rest of a prosthesis part that is not due yet */
async function loadFileDebt(db, o, b) { b = b || await loadPatientBalance(db, o); const x = await loadBalanceByPart(db, o, b); return Math.max(0, x.due ? Number(b.rest) || 0 : x.sRest); }
/* an amount owed (part of the balance b) as { s, p }: at most the rest of the prosthesis part is p; due: does the amount hold the prosthesis part at all */
function divideDebtByPart(o, b, owe, due) { const p = due ? Math.min(Math.max(0, owe), Math.max(0, splitBalanceByPart(o, b, 1).pRest)) : 0; return { s: owe - p, p }; }
/* the same amount in words, for the messages that ask or record something about it; '' for a file without a prosthesis part */
function debtByPartText(o, b, owe, due) {
  if (!(owe > 0) || !(splitBalanceByPart(o, b, 1).P > 0)) return ''; const x = divideDebtByPart(o, b, owe, due);
  return [x.s > 0 ? 'پارت جراحی ' + formatPersianNumber(x.s) + ' تومان' : '', x.p > 0 ? 'پارت پروتز ' + formatPersianNumber(x.p) + ' تومان' : ''].filter(Boolean).join(' · ');
}
/* why money of the patient is no credit: what each part costs and what was received for it */
function partAccountsNote(o, b) {
  if (b.hold || b.lost) return ''; const x = splitBalanceByPart(o, b), n = formatPersianNumber; if (!(x.P > 0)) return '';
  return ' پارت جراحی: هزینه ' + n(x.S) + '، دریافتی ' + n(x.sGot) + '؛ پارت پروتز: هزینه ' + n(x.P) + '، دریافتی ' + n(x.pGot) + ' تومان' + (x.over > 0 ? ' (' + n(x.over) + ' تومان آن از پول پارت جراحی است)' : '') + '.';
}
