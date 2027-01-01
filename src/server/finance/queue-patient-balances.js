/* money shown on the cartable cards: debts, credits, cheque differences and cheque alarms */
/* reception sees who still owes the surgery part (deposit only) on the booking list and the surgery appointment */
async function addSurgeryDebtToBookings(db, r, role, td) {
  if (role === 'staff' && r && r.ok) { try {
    const T = (Array.isArray(r.tasks) ? r.tasks : []).filter(t => t && t.kind === 'book' && !Number(t.done) && t.plan);
    const A = (Array.isArray(r.appts) ? r.appts : []).filter(a => a && a.plan && a.kind === 'surg' && a.st === 'set' && a.day >= td);
    const ids = [...new Set(T.map(t => t.plan).concat(A.map(a => a.plan)))].slice(0, 150), M = {};
    const W = {}; /* a creditor shows as one (cred); option 3 owes its % before surgery, its remaining % is shown with when it is due (oweL) */
    for (const id of ids) { const o = await getRow(db, id); if (!o || !['confirmed', 'modified'].includes(o.status)) continue;
      const d = parseJsonOr(o.data, {}) || {}, S = Number((d.parts || {}).S) || 0; /* the same amount as the referral asks for (the agreed cash is enough before the surgery) */
      const s = isPartialCashOption(d) || S > 0 ? await getStepPaymentShortfall(db, o, 'surg') : 0; if (s > 0) M[id] = s;
      try { const w = await calculateDebtOrCredit(db, o); const l = (w.later || []).filter(x => x.k === 'o3' || x.k === 'next'); if (w.c >= RCM_MIN || l.length) W[id] = { c: w.c >= RCM_MIN ? w.c : 0, l }; } catch (e) { } }
    const put = x => { if (M[x.plan]) x.owe = M[x.plan]; const w = W[x.plan]; if (w) { if (w.c) x.cred = w.c; if (w.l.length) x.oweL = w.l; } };
    T.forEach(put); A.forEach(put);
  } catch (e) { console.error('pl9 owe', e && e.message); } }
}
/* what is owed of the surgery part of a plan with 70% or more agreed in cash, whatever was paid for the prosthesis (owedNowAndLater); 0 for the others */
async function agreedPlanSurgeryRest(db, o, b) {
  const T = Math.max(0, Number(o.total) || 0); if (getSurgeryCashAgreed(parseJsonOr(o.data, {}) || {}, calculatePartCosts(o, b).S0, T, b) === null) return 0;
  const w = await calculateDebtOrCredit(db, o, b); return w.why.concat(w.later).filter(x => ['surg', 'ses', 'heal', 'diff', 'next', 'o3', 'moved', 'given'].includes(x.k)).reduce((s, x) => s + x.a, 0);
}
/* reception: the prosthesis part (oweP) shows on the impression appointment of that day, apart from the surgery part. nine1 (owner, 2026-12-24): what is still owed of the surgery part of every
   other plan (oweS) shows on the first prosthesis visit, uncovering or impression; at the uncovering for option 3 too (a patient without a prosthesis here has no other visit) */
async function addRemainingDebtToImpressionAppts(db, r, role, td) {
  if (role === 'staff' && r && r.ok) { try {
    const A = (Array.isArray(r.appts) ? r.appts : []).filter(a => a && a.plan && ['impr', 'uncover'].includes(a.kind) && a.st === 'set' && a.day >= td);
    const M = {}; for (const id of [...new Set(A.map(a => a.plan))].slice(0, 100)) { const o = await getRow(db, id); if (!o || !['confirmed', 'modified'].includes(o.status)) continue; const b = await loadPatientBalance(db, o); if (!(b.rest > 0)) continue;
      const x = await loadBalanceByPart(db, o, b), s = Math.min(b.rest, Math.max(await getStepPaymentShortfall(db, o, 'dis', 1), await agreedPlanSurgeryRest(db, o, b))); M[id] = { s, p: Math.min(Math.max(0, x.pRest), b.rest - s), due: x.due };
      if (restWaitsForImpression(parseJsonOr(o.data, {}) || {})) M[id].wait = ((await calculateDebtOrCredit(db, o, b)).later.find(y => y.i) || {}).a || 0; /* paid at the impression, not at the uncovering */ }
    A.forEach(a => { const m = M[a.plan]; if (!m) return; const s = m.s - (a.kind === 'uncover' ? m.wait || 0 : 0); if (s >= 1) { a.owe = s; a.oweS = 1; } if (a.kind === 'impr' && m.p > 0 && (m.due || a.day === td)) a.oweP = m.p; });
  } catch (e) { console.error('pl10 owe', e && e.message); } }
}
/* owner, 2026-11-11: reception sees what is left of the prosthesis part on try-in / delivery appointments (before the impression: on the day of the visit); what is still owed of the surgery part apart from it */
async function addProsthesisDebtToAppts(db, r, role, td) {
  if (role === 'staff' && r && r.ok) { try {
    const A = (Array.isArray(r.appts) ? r.appts : []).filter(a => a && a.plan && ['tryin', 'rscr', 'rabt', 'deliv'].includes(a.kind) && a.st === 'set' && a.day >= td && !a.owe);
    const M = {}; for (const id of [...new Set(A.map(a => a.plan))].slice(0, 100)) { const o = await getRow(db, id); if (!o || !['confirmed', 'modified'].includes(o.status)) continue; const b = await loadPatientBalance(db, o); if (b.rest > 0) { const x = await loadBalanceByPart(db, o, b), one = !(x.pRest > 0) || !(x.sRest > 0); M[id] = Object.assign(one ? { [x.pRest > 0 || !x.P ? 'p' : 's']: b.rest } : { s: x.sRest, p: x.pRest }, { due: x.due || !x.P }); } }
    A.forEach(a => { const m = M[a.plan]; if (!m) return; if (m.s > 0) { a.owe = m.s; a.oweS = 1; } if (m.p > 0 && (m.due || a.day === td)) a.oweP = m.p; });
  } catch (e) { console.error('m10 owe', e && e.message); } }
}
/* owner, 2026-11-11: cheques saved with a total different from what was left are marked «(مغایرت)»; the patient card shows it until the file is settled */
/* owner, 2026-12-24: for every patient with such a cheque, also one who is not on the cartable (search, archive, the file); one answer for every role,
   kept while the queue version is the same */
/* the answer of loadChequeDifferences: m = file → difference, p = file → its two parts { s, p } (a file with a prosthesis part) */
let CHEQUE_DIFFERENCE_CACHE = { v: '', m: null, p: null };
async function loadChequeDifferences(db) {
  const M = {}, P = {}, ids = (await db.prepare(`SELECT DISTINCT plan FROM pays WHERE st<>'del' AND note LIKE '%(مغایرت)%'`).all()).results.map(x => x.plan).filter(Boolean), R = await loadPlansWithMoney(db, ids);
  for (const id of ids) { const o = R[id]; if (!o) continue; const b = await loadPatientBalance(db, o), rest = Math.round(getSettlementRemainder(o, b)); if (!(Math.abs(rest) >= 1000)) continue; M[id] = rest;
    const x = await loadBalanceByPart(db, o, b); if (x.P > 0) { const p = x.due ? Math.round(x.pRest) : 0; P[id] = { s: rest - p, p }; } }
  return { m: M, p: P };
}
async function addChequeDifferences(db, r, role) {
  if (r && r.ok && Array.isArray(r.items) && ['staff', 'manager', 'consultant', 'accountant'].includes(role)) { try {
    const v = String(r.ver || '') && r.ver + '|' + tehranDay(); if (!v || CHEQUE_DIFFERENCE_CACHE.v !== v) CHEQUE_DIFFERENCE_CACHE = Object.assign({ v }, await loadChequeDifferences(db));
    const M = CHEQUE_DIFFERENCE_CACHE.m; r.items.forEach(x => { if (M[x.id]) x.m12 = M[x.id]; }); r.m12 = M; r.m12p = CHEQUE_DIFFERENCE_CACHE.p;
  } catch (e) { console.error('m12 diff', e && e.message); } }
}
/* reception: what a patient in or after surgery owes now, on the card */
async function addCurrentDebtToSurgeryCards(db, r, role) {
  if (role === 'staff' && r && r.ok && Array.isArray(r.items)) { try {
    const L = r.items.filter(x => x && x.sg && x.sg.lastDay && !x.sg.dis).slice(0, 60);
    for (const it of L) { const o = await getRow(db, it.id); if (!o) continue;
      /* what is owed now (the session(s) done while the surgery goes on) with what it is for, what waits (next session, option 3's
         remaining %, prosthesis) and a credit — the same answer as the file header and the badges */
      const w = await calculateDebtOrCredit(db, o); const p = prosthesisDebtToday(w); if (w.d > p) { it.owe = w.d - p; it.oweW = (w.why || []).filter(x => x.k !== 'prosNow').map(x => x.t).join(' + '); } if (p > 0) it.oweP = p; /* the prosthesis part is a line of its own */
      if (w.c >= RCM_MIN) it.cred = w.c; const l = (w.later || []).filter(x => x.k === 'next' || x.k === 'o3'); if (l.length) it.oweL = l; }
  } catch (e) { console.error('m50a owe', e && e.message); } }
}
/* reception: the balance of every patient it sees (kept while the queue version and the patients are the same) */
async function addReceptionBalances(db, r, role) {
  if (role === 'staff' && r && r.ok && Array.isArray(r.items)) { try {
    const S = new Set(); const add = x => { if (x && typeof x === 'object') { const id = x.plan || x.id; if (id && typeof id === 'string') S.add(id); } };
    r.items.forEach(add); for (const k of Object.keys(r)) if (k !== 'items' && Array.isArray(r[k])) r[k].forEach(add);
    const ids = [...S].sort(), key = String(r.ver || '') + '|' + tehranDay() + '|' + ids.join(',');
    if (RECEPTION_BADGE_CACHE.v !== key) RECEPTION_BADGE_CACHE = { v: key, m: await loadBalanceBadges(db, ids) };
    r.rcmBal = RECEPTION_BADGE_CACHE.m;
    /* a grouped cheque shows once in the cheque lists */
    if (Array.isArray(r.chq) && r.chq.length > 1) { const G = await loadPaymentGroups(db, r.chq.map(x => x.id)); r.chq = mergeChequeShares(r.chq, x => G[x.id] || ''); }
  } catch (e) { console.error('rcm1 queue', e && e.message); } }
}
/* consultant, manager and accountant: the same balances for the debtor / creditor badges */
async function addBalanceBadges(db, r, role) {
  if (['consultant', 'manager', 'accountant'].includes(role) && r && r.ok && Array.isArray(r.items)) { try {
    const S = new Set(); const add = x => { if (x && typeof x === 'object') { const id = x.plan || x.id; if (id && typeof id === 'string') S.add(id); } };
    r.items.forEach(add); for (const k of Object.keys(r)) if (k !== 'items' && Array.isArray(r[k])) r[k].forEach(add);
    const ids = [...S].sort(), key = String(r.ver || '') + '|' + tehranDay() + '|' + ids.join(','), C = ROLE_BADGE_CACHE[role] || {};
    if (C.v !== key) ROLE_BADGE_CACHE[role] = { v: key, m: await loadBalanceBadges(db, ids) };
    r.rcmBal = ROLE_BADGE_CACHE[role].m;
  } catch (e) { console.error('td2 badges', e && e.message); } }
}
/* reception and consultant: the cheque alarm of every patient */
async function addChequeAlarms(db, r, role) {
  if ((role === 'staff' || role === 'consultant') && r && r.ok && Array.isArray(r.items)) { try { r.cl15Chq = await loadChequeAlarms(db); } catch (e) { console.error('cl15 queue', e && e.message); } }
}
