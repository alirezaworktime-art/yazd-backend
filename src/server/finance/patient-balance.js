/* ---- fx4: one balance for every place (file, debtors / creditors, gate, refund cap), approvals, refunds, cheques ---- */
const FX4_TREATQ = ['surgdone', 'surgpart'];
const fx4Treated = o => Number(o.surgN) > 0 || !!(o.pros && o.pros !== '' && !fx5PonlyNew(o.pros)) || FX4_TREATQ.includes(o.queue || '');
/* the patient's balance from the plan row, its payments and its refunds: fx4BalCalc is in outside-plan-invoices.js */
/* layers: fx4 + M4 (finance/075: the cache of invoices outside the plan is loaded first) */
/* o._money = [payments, refunds] of a row whose money was read already with many others (rcmBalMap) */
async function fx4Bal(db, o) {
  await fx7XLoad(db);
  const [p, r] = o._money || await db.batch([db.prepare("SELECT kind, amount, st FROM pays WHERE plan=? AND st<>'del'").bind(o.id), db.prepare('SELECT amount, st FROM refunds WHERE plan=?').bind(o.id)]);
  { const d = typeof o.data === 'string' ? (parse(o.data, {}) || {}) : (o.data || {}); if (j1Need(d)) o = Object.assign({}, o, { _j1ev: (await j1Ev(db, [o.id]))[o.id] || [] }); } /* fa1 J (plans/100): an older accepted amount read from the history */
  return fx4BalCalc(o, p.results, r.results);
}
/* debtors and creditors from the same balance — layers: fx4 + M4 (finance/075: the cache of invoices outside the plan is loaded first) */
async function fx4Lists(db, role) {
  await fx7XLoad(db);
  const [pl, pa, rf] = await db.batch([db.prepare(`SELECT id, name, total, data, settle, surg, queue, surgN, pros, status FROM plans`), db.prepare(`SELECT plan, kind, amount, st FROM pays WHERE st<>'del'`), db.prepare('SELECT plan, amount, st FROM refunds')]);
  const P = {}, R = {}; pa.results.forEach(p => (P[p.plan] = P[p.plan] || []).push(p)); rf.results.forEach(x => (R[x.plan] = R[x.plan] || []).push(x));
  const debt = [], cred = [];
  { const need = pl.results.filter(o => String(o.data || '').includes('"fx4chg"') && j1Need(parse(o.data, {}) || {})); if (need.length) { const E = await j1Ev(db, need.map(o => o.id)); need.forEach(o => { o._j1ev = E[o.id] || []; }); } } /* fa1 J (plans/100) */
  for (const o of pl.results) {
    const ps = P[o.id] || [], rs = R[o.id] || []; if (!ps.length && !rs.length && !['confirmed', 'modified'].includes(o.status || '')) continue;
    const d = parse(o.data, {}) || {}, b = fx4BalCalc(Object.assign({}, o, { data: d, surg: parse(o.surg, {}) || {} }), ps, rs), ph = role === 'manager' ? '' : (((d.h) || {}).phone || '');
    const started = b.paid > 0 || b.wait > 0 || b.treated;
    if (b.rest > 0 && started && b.total > 0 && !b.hold) debt.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, wait: b.wait, rest: b.rest, q: o.queue || '' });
    if (b.credit > 0) cred.push({ id: o.id, name: o.name, phone: ph, total: b.total, paid: b.paid, credit: b.credit, rfOpen: b.rfOpen, q: o.queue || '' });
  }
  debt.sort((x, y) => y.rest - x.rest); cred.sort((x, y) => y.credit - x.credit);
  return { debt, cred };
}

const fx5PonlyNew = pros => { const p = parse(pros, null); return !!(p && p.pOnly && p.stage === 'impr' && (p.log || []).length <= 1); };

/* ---- M4: invoices for services outside the plan (category «سایر» and parts sold) are owed in the patient's file too ---- */
let FX7_X = null, FX7_XT = 0;
async function fx7XLoad(db) {
  if (FX7_X && Date.now() - FX7_XT < 60000) return; const X = {};
  try { const rows = (await db.prepare(`SELECT plan, lines, total, discC, discD, parts FROM fin_inv WHERE st='ok' AND plan NOT LIKE 'x:%'`).all()).results;
    for (const r of rows) { const L = parse(r.lines, []) || [], tot = Number(r.total) || 0, oa = L.filter(l => l && l.cat === 'o' && !td2OthL(l) /* td2: «سایر خدمات» of a surgery session are in the surgery amount already */).reduce((s, l) => s + (Number(l.amt) || 0), 0), parts = Number(r.parts) || 0;
      const x = (tot > 0 ? Math.round(oa * (tot - (Number(r.discC) || 0) - (Number(r.discD) || 0)) / tot) : 0) + parts; if (x > 0) X[r.plan] = (X[r.plan] || 0) + x; } } catch (e) { }
  FX7_X = X; FX7_XT = Date.now();
}
/* the patient's balance from the plan row, its payments and its refunds */
function fx4BalCalc(o, pays, rfs) {
  const r = planBalance(o, pays, rfs);
  addOutsidePlanInvoices(r, o);
  const sg = typeof o.surg === 'string' ? (parse(o.surg, {}) || {}) : (o.surg || {});
  subtractReturnedHealing(r, sg);
  addOpenOtherServices(r, sg);
  return r;
}
const balanceCredit = r => r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen);
/* the plan, the surgery cost difference, the payments and the refunds */
function planBalance(o, pays, rfs) {
  const d = typeof o.data === 'string' ? (parse(o.data, {}) || {}) : (o.data || {}), sg = typeof o.surg === 'string' ? (parse(o.surg, {}) || {}) : (o.surg || {}), tr = fx4Treated(o);
  let T = d.fx4chg && d.ctot != null ? j1Ctot(d, o._j1ev) : Number(o.total) || 0; /* fx5: a change not yet accepted is not owed (fa1 J, plans/100: an accepted amount older than reception's change of the total is read from the parts or, o._j1ev, the history) */
  if (d.arc && d.fx4c && d.arc.vt != null) T += Number(d.arc.vt) || 0; /* a new plan confirmed on a paper file: the paper visits stay owed too */
  const diff = Number(sg.diff) || 0, waived = Number(sg.waived) || 0;
  let total = T + diff - waived;
  const lost = !tr && o.queue === 'lost', hold = !tr && !lost && !['confirmed', 'modified'].includes(o.status || ''); /* hold: not agreed yet, what was paid is a deposit */
  if (lost) total = 0;
  let ok = 0, wait = 0, bounce = 0, arcOk = 0;
  for (const p of pays || []) { const a = Number(p.amount) || 0; if (p.st === 'ok') { ok += a; if (p.kind === 'arc') arcOk += a; } else if (p.st === 'wait' && (p.kind === 'chq' || p.kind === 'tr')) wait += a; /* tr: a part of a cheque in hand moved by a joint re-split */ else if (p.st === 'bounce') bounce += a; }
  let rfPaid = 0, rfOpen = 0; for (const r of rfs || []) { const a = Number(r.amount) || 0; if (r.st === 'paid') rfPaid += a; else if (r.st === 'open') rfOpen += a; }
  const paid = ok - rfPaid, rest = total - paid - wait;
  return { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk };
}
/* the invoices outside the plan (FX7_X) are owed too */
function addOutsidePlanInvoices(r, o) {
  const x = (FX7_X && FX7_X[o.id]) || 0; if (!x) return;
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
  let open = 0; try { open = td2OthOpen(sg); } catch (e) { }
  if (!(open > 0) || r.lost) return;
  r.total += open; r.rest += open; r.credit = balanceCredit(r); r.othOpen = open;
}
/* fx4Bal and fx4Lists load the cache FX7_X first; fx4Short asks for the balance with the step (_fx7gate) */
