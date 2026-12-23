/* ---- patch-walk: hide money fields from roles that must not see them ----
   doctor: no payment terms (pay). surgery: no payment schedule (only the keys the surgery sheet needs to price the actual cost like the plan: the discount, and (rcp1) the uncovery tariff unc,
   the surgical guide sgdj/sgda and the global discount gdm/gdv/gdw — without them the day's cost came out short and the patient falsely a creditor).
   full (PDF for surgery/doctor): also blank every tariff (price / brand prices) — the finance-free PDF does not use them. */
function pwStripSec(S) {
  if (!S || typeof S !== 'object') return S;
  const o = {};
  for (const k in S) { const v = S[k]; if (v && typeof v === 'object' && !Array.isArray(v) && ('price' in v || 'bp' in v)) { const c = Object.assign({}, v); if ('price' in c) c.price = ''; if (c.bp && typeof c.bp === 'object') { const b = {}; for (const z in c.bp) b[z] = ''; c.bp = b; } o[k] = c; } else o[k] = v; }
  return o;
}
function hideMoney(d, role, full) {
  if (!d || typeof d !== 'object') return d;
  const o = Object.assign({}, d);
  if (role === 'surgery' && !full && o.pay && typeof o.pay === 'object') { const p = {}; for (const k of ['disc', 'cs', 'cp', 'unc', 'sgdj', 'sgda', 'gdm', 'gdv', 'gdw']) if (o.pay[k] !== undefined && String(o.pay[k]).trim() !== '') p[k] = o.pay[k]; fx6bSurgPay(o, p); /* fix6b A1 */ if (Object.keys(p).length) o.pay = p; else delete o.pay; }
  else delete o.pay;
  if (full) { o.s = pwStripSec(o.s); if (o.s2) o.s2 = pwStripSec(o.s2); if (Array.isArray(o.sx)) o.sx = o.sx.map(pwStripSec); }
  return o;
}

const FX4_MONEYR = { staff: 1, consultant: 1, manager: 1, accountant: 1 };
/* doctor and surgery do not see money: parts, surgery amounts and money task texts are removed */
const FX4_SGM = ['planned', 'actual', 'diff', 'refund', 'settledDiff', 'waived', 'waiveNote', 'settleNote', 'fx4ac', 'm52d', 'fixd', 'fixl'];
function fx4Strip(r) {
  if (!r || typeof r !== 'object') return r;
  if (r.data && typeof r.data === 'object') { r.data = Object.assign({}, r.data); delete r.data.parts; delete r.data.fx4chg; delete r.data.ctot; delete r.data.ctotAt; delete r.data.q7t; if (r.data.arc && typeof r.data.arc === 'object') { r.data.arc = Object.assign({}, r.data.arc); delete r.data.arc.vt; if (Array.isArray(r.data.arc.visits)) r.data.arc.visits = r.data.arc.visits.map(v => Object.assign({}, v, { cost: 0, paid: 0 })); } }
  if (r.surg && typeof r.surg === 'object') { r.surg = Object.assign({}, r.surg); FX4_SGM.forEach(k => delete r.surg[k]); }
  if (Array.isArray(r.tasks)) r.tasks = r.tasks.map(t => ['collect', 'paylost', 'payok'].includes(t.kind) ? Object.assign({}, t, { info: '' }) : t);
  delete r.bal; delete r.owe;
  return r;
}
/* layers: fx4 (money stripped for doctor / surgery, balance added for the money roles) + fix6b (finance/057: every answer's data gets its version tag _v; an error there is ignored) */
async function fx4Post(db, r, action, role) {
  if (!r || r.ok === false) return r;
  if (role === 'surgery' || role === 'doctor') {
    if (action === 'queue') { (r.items || []).forEach(fx4Strip); if (Array.isArray(r.tasks)) fx4Strip(r); }
    else fx4Strip(r);
  }
  else if ((action === 'get' || action === 'pdfFull') && FX4_MONEYR[role] && r.id) { const o = await getRow(db, r.id); if (o) { r.bal = await fx4Bal(db, o); try { r.owe = await td2Owe(db, o, r.bal); } catch (e) { console.error('td2 owe', e && e.message); } } } /* td2 #9: owed now / credit for the file header (finance/186) */
  if (action === 'get' && FX4_MONEYR[role] && r.id) { try { r.payHist = await payHistOf(db, r.id); r.joint = await rcmJointList(db, r.id); } catch (e) { console.error('pay hist get', e && e.message); } } /* corrections of payments, joint payments (finance/payment-corrections, reception-money-requests) */
  try { if (r && r.ok !== false) { const tag = d => { if (d && typeof d === 'object') d._v = String(d.updatedAt || ''); };
    if (action === 'queue') (r.items || []).forEach(it => tag(it.data)); else tag(r.data); } } catch (e) { }
  return r;
}

/* A1: the surgery login gets cs / cp = 100 when a cash-amount plan was paid in full (the discounted total), so its cost is on the same basis */
function fx6bSurgPay(d, p) {
  const c = String(d && d.pay && d.pay.cash != null ? d.pay.cash : '').trim(); if (!c) return;
  const C = Number(toEnD(c).replace(/[^\d]/g, '')) || 0, T = j1Ctot(d); /* fa1 J (plans/100): the accepted amount, read like fx4BalCalc */
  if (T > 0 && C >= T) { p.cs = '100'; p.cp = '100'; } else { p.cs = '0'; p.cp = '0'; }
}
