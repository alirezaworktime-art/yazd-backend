/* ---- M4: invoices for services outside the plan (category «سایر» and parts sold) are owed in the patient's file too ---- */
let FX7_X = null, FX7_XT = 0;
async function fx7XLoad(db) {
  if (FX7_X && Date.now() - FX7_XT < 60000) return; const X = {};
  try { const rows = (await db.prepare(`SELECT plan, lines, total, discC, discD, parts FROM fin_inv WHERE st='ok' AND plan NOT LIKE 'x:%'`).all()).results;
    for (const r of rows) { const L = parse(r.lines, []) || [], tot = Number(r.total) || 0, oa = L.filter(l => l && l.cat === 'o' && !td2OthL(l) /* td2: «سایر خدمات» of a surgery session are in the surgery amount already */).reduce((s, l) => s + (Number(l.amt) || 0), 0), parts = Number(r.parts) || 0;
      const x = (tot > 0 ? Math.round(oa * (tot - (Number(r.discC) || 0) - (Number(r.discD) || 0)) / tot) : 0) + parts; if (x > 0) X[r.plan] = (X[r.plan] || 0) + x; } } catch (e) { }
  FX7_X = X; FX7_XT = Date.now();
}
/* layers: fx4 (finance/053: the patient's balance from the plan row, its payments and its refunds) + M4 (the invoices outside the plan, FX7_X, are owed too) */
function fx4BalCalc__0(o, pays, rfs) {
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
  const r = { total, paid, wait, bounce, rest, credit: hold ? 0 : Math.max(0, paid - total - rfOpen), rfOpen, rfPaid, diff, waived, treated: tr ? 1 : 0, hold: hold ? 1 : 0, lost: lost ? 1 : 0, arcOk };
  /* M4 */
  const x = (FX7_X && o && FX7_X[o.id]) || 0; if (!x) return r;
  if (o._fx7gate && o._fx7gate !== 'deliv') { const used = Math.min(Math.max(0, r.paid), x); r.paid -= used; r.rest = r.total - r.paid - r.wait; return r; } /* the plan's payment gate does not count money paid for other services */
  r.total += x; r.rest = r.total - r.paid - r.wait; r.credit = r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen); r.xtra = x; return r;
}
/* fx4BalCalc layer 1 (was surgery/healing-deposit.js) */
function fx4BalCalc__1(o) { const r = fx4BalCalc__0.apply(this, arguments); try { const sg = typeof (o && o.surg) === 'string' ? (parse(o.surg, {}) || {}) : ((o && o.surg) || {}), hb = Math.max(0, Number(sg.hlBack) || 0);
  if (hb && r && !r.lost) { r.total -= hb; r.rest -= hb; r.credit = r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen); r.hlBack = hb; } } catch (e) { } return r; }
/* fx4BalCalc layer 2 (was finance/surgeon-day-fees.js) */
function fx4BalCalc(o) { const r = fx4BalCalc__1.apply(this, arguments); try { const sg = typeof (o && o.surg) === 'string' ? (parse(o.surg, {}) || {}) : ((o && o.surg) || {}), a = td2OthOpen(sg);
  if (a > 0 && r && !r.lost) { r.total += a; r.rest += a; r.credit = r.hold ? 0 : Math.max(0, r.paid - r.total - r.rfOpen); r.othOpen = a; } } catch (e) { } return r; }
/* fx4Bal and fx4Lists (finance/053) load this cache first (layer M4) */
/* fx4Short (finance/053) asks for the balance with the step, _fx7gate (layer M4) */
