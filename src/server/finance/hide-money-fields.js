/* money fields taken out of an answer for the roles that must not see them, and added for the others */
/* ---- which money fields each role gets ----
   doctor: no payment terms (pay). surgery: no payment schedule (only the keys the surgery sheet needs to price the actual cost like the plan: the discount, its rounding (exact, discExact), and (rcp1) the uncovery tariff unc,
   the surgical guide sgdj/sgda and the global discount gdm/gdv/gdw — without them the day's cost came out short and the patient falsely a creditor).
   full (PDF for surgery/doctor): also blank every tariff (price / brand prices) — the finance-free PDF does not use them. */
function blankSectionPrices(S) {
  if (!S || typeof S !== 'object') return S;
  const o = {};
  for (const k in S) { const v = S[k]; if (v && typeof v === 'object' && !Array.isArray(v) && ('price' in v || 'bp' in v)) { const c = Object.assign({}, v); if ('price' in c) c.price = ''; if (c.bp && typeof c.bp === 'object') { const b = {}; for (const z in c.bp) b[z] = ''; c.bp = b; } o[k] = c; } else o[k] = v; }
  return o;
}
function hideMoney(d, role, full) {
  if (!d || typeof d !== 'object') return d;
  const o = Object.assign({}, d);
  if (role === 'surgery' && !full && o.pay && typeof o.pay === 'object') { const p = {}; for (const k of ['disc', 'cs', 'cp', 'unc', 'sgdj', 'sgda', 'gdm', 'gdv', 'gdw', 'exact', 'discExact']) if (o.pay[k] !== undefined && String(o.pay[k]).trim() !== '') p[k] = o.pay[k]; setSurgeryPaidPercents(o, p); if (Object.keys(p).length) o.pay = p; else delete o.pay; }
  else delete o.pay;
  if (full) { o.s = blankSectionPrices(o.s); if (o.s2) o.s2 = blankSectionPrices(o.s2); if (Array.isArray(o.sx)) o.sx = o.sx.map(blankSectionPrices); }
  return o;
}

const BALANCE_VIEW_ROLES = { staff: 1, consultant: 1, manager: 1, accountant: 1 };
/* doctor and surgery do not see money: parts, surgery amounts and money task texts are removed */
const SURGERY_MONEY_FIELDS = ['planned', 'actual', 'diff', 'refund', 'settledDiff', 'settledPrs', 'endPrs', 'settledWas', 'typeCut', 'planP', 'waived', 'waiveNote', 'wvLog', 'settleNote', 'settlePaid', 'diffPays', 'fx4ac', 'm52d', 'fixd', 'fixl'];
function stripMoneyFields(r) {
  if (!r || typeof r !== 'object') return r;
  if (r.data && typeof r.data === 'object') { r.data = Object.assign({}, r.data); delete r.data.parts; delete r.data.fx4chg; delete r.data.ctot; delete r.data.ctotAt; delete r.data.q7t; if (r.data.arc && typeof r.data.arc === 'object') { r.data.arc = Object.assign({}, r.data.arc); ['vt', 'sd', 'sb', 'sx', 'se', 'sc', 'np'].forEach(k => delete r.data.arc[k]); if (Array.isArray(r.data.arc.visits)) r.data.arc.visits = r.data.arc.visits.map(v => Object.assign({}, v, { cost: 0, paid: 0 })); } }
  if (r.surg && typeof r.surg === 'object') { r.surg = Object.assign({}, r.surg); SURGERY_MONEY_FIELDS.forEach(k => delete r.surg[k]);
    if (Array.isArray(r.surg.sessions)) r.surg.sessions = r.surg.sessions.map(x => { if (!x || !x.rowTariffs) return x; const y = Object.assign({}, x); delete y.rowTariffs; return y; }); }
  if (Array.isArray(r.tasks)) r.tasks = r.tasks.map(t => ['collect', 'paylost', 'payok'].includes(t.kind) ? Object.assign({}, t, { info: '' }) : t);
  delete r.bal; delete r.owe;
  return r;
}
/* the last step of every answer: money stripped for doctor / surgery, the balance added for the money roles, and the data's version tag _v (an error there is ignored) */
async function finishMoneyInAnswer(db, r, action, role) {
  if (!r || r.ok === false) return r;
  if (role === 'surgery' || role === 'doctor') {
    if (action === 'queue') { (r.items || []).forEach(stripMoneyFields); if (Array.isArray(r.tasks)) stripMoneyFields(r); }
    else stripMoneyFields(r);
  }
  else if ((action === 'get' || action === 'pdfFull') && BALANCE_VIEW_ROLES[role] && r.id) { const o = await getRow(db, r.id); if (o) { if (r.data && typeof r.data === 'object' && cashDiscountTurnsExact(o.status, r.data, parseJsonOr(o.surg, null), Number(o.total) || 0)) r.data._discountTurnsExact = 1; /* for the plan form */ r.bal = await loadPatientBalance(db, o); delete r.bal.diffPays; r.bal.part = calculatePartCosts(o, r.bal); { const ahead = (r.bal.prosAhead || 0) + (r.bal.sesPaidS || 0); if (ahead) r.bal.part.ahead = ahead; } /* money recorded for the surgery part that is of the prosthesis part (a typed second delivery is of it) */ if (r.bal.held) r.bal.part.held = { s: r.bal.held.s, p: r.bal.held.p }; /* the money of each part still here after money was given back */ { const sg = parseJsonOr(o.surg, {}) || {}; r.bal.part.pros = splitOpenSurgeryDifference(o, (Number(sg.diff) || 0) - (Number(sg.settledDiff) || 0), r.bal).pros || 0; } /* of the open surgery difference, what is of the prosthesis */ if (o.settle === 'pending' || r.bal.part.S > r.bal.part.S0) r.bal.part.due = surgeryDifferenceToCollect(o, r.bal); /* what is still to be received for the surgery difference */ if (r.bal.agreedNow !== undefined) r.bal.part.plan = surgeryDifferenceMissing(o, r.bal).plan; /* the plan's own cheque that is not recorded yet */ try { r.owe = await calculateDebtOrCredit(db, o, r.bal); if (action === 'get' && r.bal.treated) r.bal.part.acc = await loadSurgeryPartAccount(db, o); /* the receipts of the surgery part */ } catch (e) { console.error('td2 owe', e && e.message); } delete r.bal.prosAhead; delete r.bal.prosAheadLate; delete r.bal.held; delete r.bal.sesPaidS; delete r.bal.besideParts; delete r.bal.sinceSurgery; } } /* td2 #9: owed now / credit for the file header */
  if (action === 'get' && BALANCE_VIEW_ROLES[role] && r.id) { try { r.payHist = await loadPaymentHistory(db, r.id); r.joint = await listJointPayments(db, r.id); } catch (e) { console.error('pay hist get', e && e.message); } } /* corrections of payments, joint payments (finance/payment-edit, reception-money-requests) */
  try { if (r && r.ok !== false) { const tag = d => { if (d && typeof d === 'object') d._v = String(d.updatedAt || ''); };
    if (action === 'queue') (r.items || []).forEach(it => tag(it.data)); else tag(r.data); } } catch (e) { }
  return r;
}

/* A1: the surgery login gets cs / cp = 100 when a cash-amount plan was paid in full (the discounted total), so its cost is on the same basis */
function setSurgeryPaidPercents(d, p) {
  const c = String(d && d.pay && d.pay.cash != null ? d.pay.cash : '').trim(); if (!c || isPartialCashOption(d)) return; /* option 3 has no typed cash (isCashDiscountActive) */
  const C = Number(toEnglishDigits(c).replace(/[^\d]/g, '')) || 0, T = resolveAcceptedTotal(d); /* fa1 J: the accepted amount, read like calculatePatientBalance */
  if (T > 0 && C >= T) { p.cs = '100'; p.cp = '100'; } else { p.cs = '0'; p.cp = '0'; }
}
