/* accounting reports: journal, trial balance, ledger, parties, payees, statements, budget, tax */
const FIN_JRN_MAX = 3000, FIN_LED_MAX = 5000; /* the newest rows of a long period are sent; what is left out is told (more / skip), never dropped silently */
async function getJournal(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), src = String(req.src || '');
  const wh = `FROM fin_doc WHERE day>=? AND day<=?${src ? ' AND src=?' : ''}${req.void ? '' : " AND st='ok'"}`, wa = [from, to].concat(src ? [src] : []);
  const [ds, ct] = await db.batch([db.prepare(`SELECT * ${wh} ORDER BY day DESC, no DESC LIMIT ${FIN_JRN_MAX}`).bind(...wa), db.prepare(`SELECT COUNT(*) n ${wh}`).bind(...wa)]); ds.results.reverse();
  const ids = ds.results.map(d => d.id), lines = [];
  for (let i = 0; i < ids.length; i += 400) { const part = ids.slice(i, i + 400); const r = await db.prepare(`SELECT * FROM fin_line WHERE doc IN (${part.map(() => '?').join(',')})`).bind(...part).all(); lines.push(...r.results); }
  const by = {}; lines.forEach(l => (by[l.doc] = by[l.doc] || []).push(l));
  return { ok: true, from, to, more: Math.max(0, ct.results[0].n - ds.results.length), docs: ds.results.map(d => Object.assign(d, { lines: by[d.id] || [] })) };
}
async function getTrialBalance(db, req) {
  const from = isDay(req.from) ? req.from : '0000-01-01', to = isDay(req.to) ? req.to : tehranDay();
  const [op, pe, ac] = await db.batch([db.prepare('SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day<? GROUP BY acc').bind(from), db.prepare('SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day>=? AND day<=? GROUP BY acc').bind(from, to), db.prepare('SELECT * FROM fin_acc ORDER BY code')]);
  const m = {}; op.results.forEach(r => { m[r.acc] = { odr: r.dr || 0, ocr: r.cr || 0, dr: 0, cr: 0 }; }); pe.results.forEach(r => { (m[r.acc] = m[r.acc] || { odr: 0, ocr: 0, dr: 0, cr: 0 }); m[r.acc].dr = r.dr || 0; m[r.acc].cr = r.cr || 0; });
  return { ok: true, from, to, accs: ac.results, rows: Object.keys(m).map(a => Object.assign({ acc: a }, m[a])) };
}
/* the ledger of an account and everything under it (fin_acc.parent), as the trial balance adds them up (tree, or a code
   shorter than 4 digits); else the account itself, as the bank reconciliation needs it: 1101 and 1104 are money accounts with others under them. A period longer than FIN_LED_MAX lines sends the
   newest ones; skip = { n, dr, cr, rec } sums the older lines of the period that are not sent (rec: the reconciled part, dr − cr; rcv: the receipts of 1106, as the page «دریافت‌ها» lists them), so the page's totals
   and running balance stay those of the whole period */
async function getLedger(db, req) {
  const acc = String(req.acc || ''), party = req.party !== undefined ? String(req.party) : null, from = isDay(req.from) ? req.from : '0000-01-01', to = isDay(req.to) ? req.to : tehranDay();
  const inA = !req.tree && acc.length >= 4 ? '=?' : 'IN (WITH RECURSIVE a(code) AS (SELECT ? UNION SELECT f.code FROM fin_acc f JOIN a ON f.parent=a.code) SELECT code FROM a)', pc = party !== null ? ' AND l.party=?' : '', pa = party !== null ? [party] : [];
  const [ob, ln, pt] = await db.batch([db.prepare(`SELECT COALESCE(SUM(dr),0) dr, COALESCE(SUM(cr),0) cr FROM fin_line l WHERE live=1 AND acc ${inA} AND day<?${pc}`).bind(acc, from, ...pa),
    db.prepare(`SELECT l.*, d.no, d.desc, d.src, d.ref FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc ${inA} AND l.day>=? AND l.day<=?${pc} ORDER BY l.day DESC, d.no DESC, l.rowid DESC LIMIT ${FIN_LED_MAX}`).bind(acc, from, to, ...pa),
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(l.dr),0) dr, COALESCE(SUM(l.cr),0) cr, COALESCE(SUM(CASE WHEN l.rec=1 THEN l.dr-l.cr ELSE 0 END),0) rec, COALESCE(SUM(CASE WHEN (d.src='pchr' AND l.dr>0) OR (COALESCE(d.src,'')<>'pchr' AND l.cr>0) THEN l.cr-l.dr ELSE 0 END),0) rcv FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE l.live=1 AND l.acc ${inA} AND l.day>=? AND l.day<=?${pc}`).bind(acc, from, to, ...pa)]);
  const L = ln.results.reverse(), t = pt.results[0], sum = f => L.reduce((a, l) => a + (Number(f(l)) || 0), 0);
  const skip = t.n > L.length ? { n: t.n - L.length, dr: t.dr - sum(l => l.dr), cr: t.cr - sum(l => l.cr), rec: t.rec - sum(l => l.rec ? l.dr - l.cr : 0), rcv: t.rcv - sum(l => (l.src === 'pchr' ? l.dr > 0 : l.cr > 0) ? l.cr - l.dr : 0) } : null;
  return { ok: true, acc, party, from, to, open: (ob.results[0].dr || 0) - (ob.results[0].cr || 0), lines: L, skip };
}
async function listPartyBalances(db, req) {
  const acc = String(req.acc || '1106'), to = isDay(req.to) ? req.to : tehranDay();
  const { results } = await db.prepare(`SELECT party, MAX(pname) pname, SUM(dr) dr, SUM(cr) cr, MAX(day) last FROM fin_line WHERE live=1 AND acc=? AND day<=? AND party<>'' GROUP BY party`).bind(acc, to).all();
  return { ok: true, acc, to, rows: results.map(r => Object.assign(r, { bal: (r.dr || 0) - (r.cr || 0) })).filter(r => req.all || r.bal !== 0).sort((a, b) => Math.abs(b.bal) - Math.abs(a.bal)) };
}
async function getPayeeStatement(db, req) {
  const pid = String(req.pid || ''), from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  const p = await db.prepare('SELECT * FROM fin_payee WHERE id=?').bind(pid).first(); if (!p) return { ok: false, error: 'پیدا نشد.' };
  const inv = await db.prepare(`SELECT id, no, day, pname, lines, discD FROM fin_inv WHERE st='ok' AND day>=? AND day<=? AND (lines LIKE ? OR lines LIKE ?) ORDER BY day`).bind(from, to, '%"payee":"' + pid + '"%', '%"sp":"' + pid + '"%').all(); /* td4 #8: a clinic-income line names its doctor in sp */
  const rows = []; inv.results.forEach(v => parseJsonOr(v.lines, []).forEach(l => { if (l.sp ? l.sp === pid : l.payee === pid) rows.push({ day: v.day, no: v.no, pname: v.pname, svc: l.name, qty: l.qty, amt: l.sp ? 0 : l.amt, fee: l.fee, feeNet: l.feeNet }); })); /* a clinic-income line is its doctor's for the share only; the patient's amount is the clinic's */
  const led = await getLedger(db, { acc: '2103', party: 'd:' + pid, from, to });
  return { ok: true, payee: p, from, to, rows, open: led.open, lines: led.lines, skip: led.skip };
}
async function getFinancialStatements(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay();
  const [pl, bs, ac] = await db.batch([db.prepare(`SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day>=? AND day<=? AND (acc LIKE '4%' OR acc LIKE '5%' OR acc LIKE '6%') GROUP BY acc`).bind(from, to),
    db.prepare(`SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day<=? GROUP BY acc`).bind(to), db.prepare('SELECT * FROM fin_acc ORDER BY code')]);
  return { ok: true, from, to, pl: pl.results, bs: bs.results, accs: ac.results };
}
async function getFinanceDashboard(db, req) {
  await initJointPayments(db); const td = tehranDay(), m0 = addDays(-29), w = addDays(7);
  const [bal, pl, cin, cout, ar, dp, mon] = await db.batch([db.prepare(`SELECT acc, SUM(dr-cr) b FROM fin_line WHERE live=1 AND (acc LIKE '1101%' OR acc LIKE '1102%' OR acc LIKE '1103%' OR acc LIKE '1104%') GROUP BY acc`),
    db.prepare(`SELECT SUBSTR(acc,1,1) g, SUM(cr-dr) v FROM fin_line WHERE live=1 AND day>=? AND day<=? AND (acc LIKE '4%' OR acc LIKE '5%' OR acc LIKE '6%') GROUP BY g`).bind(m0, td),
    db.prepare(`SELECT COUNT(DISTINCT CASE WHEN COALESCE(grp,'')<>'' THEN grp ELSE id END) n, COALESCE(SUM(amount),0) s FROM pays WHERE kind='chq' AND st='wait' AND due<=?`).bind(w), db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM fin_chqo WHERE st='wait' AND due<=?`).bind(w),
    db.prepare(`SELECT COALESCE(SUM(dr-cr),0) b FROM fin_line WHERE live=1 AND acc='1106'`), db.prepare(`SELECT COALESCE(SUM(cr-dr),0) b FROM fin_line WHERE live=1 AND acc='2103'`),
    db.prepare('SELECT 1')]);
  const months = [];
  for (const m of (Array.isArray(req.months) ? req.months : []).slice(0, 12).filter(m => m && isDay(m.from) && isDay(m.to))) {
    const r = await db.prepare(`SELECT SUM(CASE WHEN acc LIKE '4%' THEN cr-dr ELSE 0 END) inc, SUM(CASE WHEN acc LIKE '5%' OR acc LIKE '6%' THEN dr-cr ELSE 0 END) exp FROM fin_line WHERE live=1 AND day>=? AND day<=?`).bind(m.from, m.to).first();
    months.push({ m: m.k, inc: (r && r.inc) || 0, exp: (r && r.exp) || 0 }); }
  const accs = await loadAccountMap(db);
  return { ok: true, today: td, balances: bal.results.map(r => ({ acc: r.acc, name: (accs[r.acc] || {}).name || r.acc, b: r.b })), pl: pl.results, chqIn: cin.results[0], chqOut: cout.results[0], ar: ar.results[0].b, docPay: dp.results[0].b, months };
}
/* the discounts of an invoice by the person of each line → [[name, amount], …], together discC + discD: a doctor's discount on the line it was taken from
   (fee − feeNet); the cash discount (cd) on the lines it was taken of, as its base (cd.b, less the general discount) tells: the surgery services, then the
   «سایر خدمات», the healings only of a plan whose discount covers them; the clinic's part of the consultant's general discount on every line but the healings;
   any other discount of the clinic on every line. Each by line amount, the remainder on the last line that has one. The invoice of a correction in a closed
   period holds the changed lines of two states, now and with minus as they were, so its discounts are those of the state now less those of the state before */
function listInvoiceDiscounts(v) {
  if (isCorrectionInvoice(v)) { const c = parseJsonOr(v.cr, {}) || {}; return listInvoiceDiscounts(c.now || {}).concat(listInvoiceDiscounts(c.was || {}).map(([n, a]) => [n, -a])); }
  const L = Array.isArray(v.lines) ? v.lines : parseJsonOr(v.lines, []) || [], D = L.map(l => l.feeNet == null ? 0 : Math.max(0, (Number(l.fee) || 0) - (Number(l.feeNet) || 0)));
  const amountOf = l => Math.max(0, Number(l.amt) || 0), sumOf = X => X.reduce((a, l) => a + amountOf(l), 0);
  let left = (Number(v.discC) || 0) + (Number(v.discD) || 0) - D.reduce((a, b) => a + b, 0);
  const spread = (a, takes) => { const X = L.filter(l => amountOf(l) && takes(l)), t = sumOf(X); if (!a || !t) return; let rest = a; left -= a;
    L.forEach((l, i) => { if (!X.includes(l)) return; const s = l === X[X.length - 1] ? rest : Math.round(a * amountOf(l) / t); D[i] += s; rest -= s; }); };
  const healing = l => isHealingDepositLine(l), surgery = l => l.cat === 's' && !healing(l), other = l => l.cat !== 's' && isOtherServiceLine(l), gd = Math.max(0, Number(v.gdT) || 0);
  const cash = Math.max(0, Math.min(left, getInvoiceCashDiscount(v))), general = Math.max(0, Math.min(left - cash, gd - (Number(v.discD) || 0)));
  if (cash) { const b = Number((parseJsonOr(v.cd, null) || v.cd).b) || 0, s = sumOf(L.filter(surgery)), o = sumOf(L.filter(other)); spread(cash, l => surgery(l) || (b + gd > s && other(l)) || (b > s + o && l.cat === 's')); }
  spread(general, l => !healing(l)); spread(left, () => true);
  return L.map((l, i) => [l.pname, D[i]]).concat(left ? [['کلینیک', left]] : []);
}
async function getProfitReport(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-30), to = isDay(req.to) ? req.to : tehranDay(), set = await readAccountingSettings(db);
  const [iv, co, mv, lb, hr, fg] = await db.batch([db.prepare(`SELECT * FROM fin_inv WHERE st='ok' AND day>=? AND day<=?`).bind(from, to), db.prepare('SELECT * FROM fin_cost'),
    db.prepare(`SELECT m.ref, m.delta, i.kind, i.b FROM inv_moves m JOIN inv_items i ON i.id=m.item WHERE (m.type='use' OR (m.type='ret' AND COALESCE(m.ref,'')<>'')) AND m.at>=? AND m.at<?`).bind(new Date(from + 'T00:00:00+03:30').toISOString(), new Date(addDays(1, to) + 'T00:00:00+03:30').toISOString()),
    db.prepare(`SELECT plan, data FROM labs WHERE st<>'cancel' AND created>=? AND created<?`).bind(new Date(from + 'T00:00:00+03:30').toISOString(), new Date(addDays(1, to) + 'T00:00:00+03:30').toISOString()),
    db.prepare(`SELECT d.src, l.party, l.pname, l.dr, l.cr FROM fin_line l JOIN fin_doc d ON d.id=l.doc WHERE d.src IN ('hlr','cdd') AND l.live=1 AND l.acc='1106' AND l.day>=? AND l.day<=?`).bind(from, to),
    db.prepare(`SELECT party, MAX(pname) pname, SUM(cr-dr) a FROM fin_line WHERE live=1 AND acc='1106' AND day>=? AND day<=? AND doc IN (SELECT doc FROM fin_line WHERE live=1 AND acc=?) GROUP BY party`).bind(from, to, await getPatientDifferenceAccount(db))]);
  const C = {}; co.results.forEach(c => C[c.k] = c.cost);
  const P = {}, D = {}, pat = (party, name) => P[party] = P[party] || { party, name, rev: 0, disc: 0, parts: 0, fees: 0, imp: 0, lab: 0, docs: {} };
  const one = n => D[n] = D[n] || { name: n, rev: 0, disc: 0, fees: 0, n: 0, pats: new Set() };
  iv.results.forEach(v => { const x = pat(v.party, v.pname); x.rev += v.total; x.disc += v.discC + v.discD; x.parts += v.parts; x.fees += v.fees;
    listInvoiceDiscounts(v).forEach(([n, a]) => { if (a) one(n).disc += a; }); /* what the patient did not pay is nobody's share: «سهم کلینیک» of a row is its income less its discounts and its doctor shares */
    parseJsonOr(v.lines, []).forEach(l => { const d = one(l.pname); d.rev += l.amt; d.n += l.qty; d.pats.add(v.party); x.docs[l.pname] = 1;
      if (l.sp && l.spn) { const e = one(l.spn); e.fees += l.feeNet || 0; e.pats.add(v.party); } else d.fees += l.feeNet || 0; }); }); /* td4 #8: the revenue of a clinic-income line is the clinic's, its share the doctor's */
  /* healings given back (returnHealingDeposit): the income of the clinic's healing line goes back on the day of the return, as in the ledger (4101) */
  const lessForClinic = (l, a) => { pat(l.party, l.pname).disc += a; one('کلینیک').disc += a; }; /* less income without an invoice: the doctors' shares are not touched, so it is the clinic's */
  hr.results.forEach(l => { if (l.src === 'cdd') { lessForClinic(l, (Number(l.cr) || 0) - (Number(l.dr) || 0)); return; } /* the cash discount of a closed period, posted later */ const a = Number(l.cr) || 0; pat(l.party, l.pname).rev -= a; one('کلینیک').rev -= a; });
  /* forgiven in a settlement (forgiven-amounts.js): less income of that patient, as in the ledger */
  fg.results.forEach(l => { if (Number(l.a)) lessForClinic(l, Number(l.a)); });
  mv.results.forEach(m => { const x = pat('p:' + m.ref, ''); x.imp += -m.delta * (C[m.kind + ':' + m.b] || C[m.kind] || 0); });
  lb.results.forEach(l => { const x = pat('p:' + l.plan, ''); const d = parseJsonOr(l.data, {}); x.lab += ((d.teeth || []).length || 1) * (set.labUnit || 0); });
  const names = Object.keys(P).filter(k => k.startsWith('p:') && !P[k].name).map(k => k.slice(2));
  for (let i = 0; i < names.length; i += 300) { const part = names.slice(i, i + 300); const r = await db.prepare(`SELECT id, name FROM plans WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part).all(); r.results.forEach(o => { if (P['p:' + o.id]) P['p:' + o.id].name = o.name; }); }
  const rows = Object.values(P).filter(x => x.name || x.rev || x.disc || x.parts || x.fees || x.imp || x.lab /* not a deleted file whose stock is back */).map(x => Object.assign(x, { docs: Object.keys(x.docs).join('، '), profit: x.rev - x.disc + x.parts - x.fees - x.imp - x.lab }));
  return { ok: true, from, to, rows: rows.sort((a, b) => b.profit - a.profit), docs: Object.values(D).map(d => Object.assign(d, { pats: d.pats.size, share: d.rev - d.disc - d.fees })).sort((a, b) => b.rev - a.rev) };
}
async function runBudgetOp(db, req) {
  if (req.op === 'save') { const ops = (Array.isArray(req.rows) ? req.rows : []).slice(0, 2000).map(r => parseNonNegativeAmount(r.amount) ? db.prepare('INSERT OR REPLACE INTO fin_budget (month,acc,amount) VALUES (?,?,?)').bind(trimToLength(r.month, 10), trimToLength(r.acc, 10), parseNonNegativeAmount(r.amount)) : db.prepare('DELETE FROM fin_budget WHERE month=? AND acc=?').bind(trimToLength(r.month, 10), trimToLength(r.acc, 10)));
    for (let i = 0; i < ops.length; i += 80) await db.batch(ops.slice(i, i + 80)); return { ok: true }; }
  // months are jalali labels (1405-08) with their gregorian day ranges sent by the client
  const months = (Array.isArray(req.months) ? req.months : []).slice(0, 12).filter(m => m && isDay(m.from) && isDay(m.to));
  const bud = await db.prepare(`SELECT * FROM fin_budget WHERE month IN (${months.map(() => '?').join(',') || "''"})`).bind(...months.map(m => m.k)).all();
  const act = [];
  for (const m of months) { const r = await db.prepare(`SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day>=? AND day<=? AND (acc LIKE '4%' OR acc LIKE '5%' OR acc LIKE '6%') GROUP BY acc`).bind(m.from, m.to).all(); r.results.forEach(x => act.push(Object.assign({ month: m.k }, x))); }
  return { ok: true, budget: bud.results, actual: act };
}
async function getTaxReport(db, req) {
  const from = isDay(req.from) ? req.from : addDays(-90), to = isDay(req.to) ? req.to : tehranDay(), set = await readAccountingSettings(db);
  const [iv, ln, pr] = await db.batch([db.prepare(`SELECT lines, parts, discC, discD, total FROM fin_inv WHERE st='ok' AND day>=? AND day<=?`).bind(from, to),
    db.prepare(`SELECT acc, SUM(dr) dr, SUM(cr) cr FROM fin_line WHERE live=1 AND day>=? AND day<=? GROUP BY acc`).bind(from, to),
    db.prepare(`SELECT p.*, e.name FROM fin_payroll p LEFT JOIN fin_emp e ON e.id=p.emp WHERE p.st='posted' AND p.month>=? AND p.month<=?`).bind(String(req.m1 || ''), String(req.m2 || 'zzzz'))]);
  const by = { s: 0, p: 0, o: 0, parts: 0 }; iv.results.forEach(v => { parseJsonOr(v.lines, []).forEach(l => { by[l.cat] = (by[l.cat] || 0) + l.amt; }); by.parts += v.parts; });
  const base = (set.vatCats || []).reduce((a, k) => a + (by[k] || 0), 0);
  return { ok: true, from, to, by, vatBase: base, vat: Math.round(base * (set.vatRate || 0) / 100), lines: ln.results, payroll: pr.results.map(p => Object.assign(p, { data: parseJsonOr(p.data, {}) })), set };
}
