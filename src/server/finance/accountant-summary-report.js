/* the summary of receipts, expenses and cash days for the accountant and the manager */
async function getAccountingReport(db, req, role) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), a = getTehranDayStartIso(from), b = getTehranDayStartIso(addDays(1, to));
  const py = { results: await loadPaymentsByReceiptDay(db, from, to) };
  const [ex, pl, pa] = await db.batch([
    db.prepare(`SELECT cat, amount FROM exp WHERE del=0 AND day>=? AND day<=?`).bind(from, to),
    db.prepare('SELECT 1 WHERE 0'), db.prepare('SELECT 1 WHERE 0')]);
  const inc = { cash: 0, card: 0, chq: 0, chqWait: 0, chqBounce: 0 };
  for (const p of py.results) { const v = Number(p.amount) || 0; if (p.st === 'del') continue; if (p.kind === 'arc') { inc.arc = (inc.arc || 0) + (p.st === 'ok' ? v : 0); continue; } if (p.kind === 'chq') { if (p.st === 'ok') inc.chq += v; else if (p.st === 'bounce') inc.chqBounce += v; else inc.chqWait += v; } else if (p.st === 'ok') inc[p.kind === 'card' ? 'card' : 'cash'] += v; }
  const exp = {}; for (const e of ex.results) exp[e.cat] = (exp[e.cat] || 0) + e.amount;
  { const rf = await db.prepare(`SELECT COALESCE(SUM(amount),0) s FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(a, b).first(); if (rf && Number(rf.s)) exp.refund = Number(rf.s); }
  const paid = {}, wait = {}; for (const p of pa.results) { if (p.st === 'ok') paid[p.plan] = (paid[p.plan] || 0) + (Number(p.amount) || 0); else if (p.kind === 'chq' && p.st === 'wait') wait[p.plan] = (wait[p.plan] || 0) + (Number(p.amount) || 0); }
  const { debt, cred, pros, ahead } = await listDebtorsAndCreditors(db, role);
  debt.sort((x, y) => y.rest - x.rest);
  /* walk-in patients (no file, party «x:…») with an unpaid invoice: their open balance in the ledger, a list of its own (not in debt / debtSum) */
  let walk = []; try { await initFinance(db); await syncVouchers(db); walk = (await db.prepare(`SELECT MAX(pname) name, SUM(dr)-SUM(cr) rest FROM fin_line WHERE live=1 AND acc='1106' AND party LIKE 'x:%' GROUP BY party HAVING SUM(dr)-SUM(cr)>0 ORDER BY rest DESC`).all()).results; } catch (e) { console.error('accReport walk', e && e.message); }
  const byPos = (await db.prepare(`SELECT COALESCE(pos,'') id, SUM(amount) s, COUNT(*) n FROM pays WHERE kind='card' AND st='ok' AND at>=? AND at<? GROUP BY COALESCE(pos,'') ORDER BY s DESC`).bind(a, b).all()).results;
  return { ok: true, byPos, from, to, inc, exp, debt: debt.slice(0, 300), debtSum: debt.reduce((s, d) => s + d.rest, 0), debtSurg: debt.reduce((s, d) => s + d.surg, 0), debtPros: debt.reduce((s, d) => s + d.pros, 0), ahead: ahead.slice(0, 300), aheadSum: ahead.reduce((s, d) => s + d.paid, 0), pros: pros.slice(0, 300), prosSum: pros.reduce((s, d) => s + d.rest, 0), cred: cred.slice(0, 300), credSum: cred.reduce((s, d) => s + d.credit + d.creditW, 0), walk: walk.slice(0, 300), walkSum: walk.reduce((s, d) => s + d.rest, 0) };
}
