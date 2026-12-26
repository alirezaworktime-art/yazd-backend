/* management reports: receipts, debts, cheques, refunds, settlements, profit, service income, discounts */
/* fa1 G: the payments of paper files (kind 'arc', dated on their real day) are receipts like the others — the same rows as «مالی» (runFinanceReportOp) and the dashboard */
async function loadPaymentsInRange(db, q) { await initJointPayments(db); return loadPaymentsByReceiptDay(db, q.from, q.to); }
/* one cheque for two files is two rows with the same grp: counted once (as in cashDay), its shares summed */
const createSharedChequeCounter = () => { const S = new Set(); return x => { if (x.kind !== 'chq' || !x.grp) return 1; if (S.has(x.grp)) return 0; S.add(x.grp); return 1; }; };
MANAGEMENT_REPORTS.rev = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f), ids = new Set(P.map(p => p.id)), all = !q.f || (!q.f.doc && !q.f.brand), A = {};
  P.forEach(p => { const d = toTehranDayOrBlank(p.ca); if (p.conf && isDayInRange(d, q)) addToGroupTotals(A, d, { val: p.t, conf: 1 }); if (p.pv != null && isDayInRange(p.cd, q)) addToGroupTotals(A, p.cd, { val: p.pv, conf: 1 }); });
  (await loadPaymentsInRange(db, q)).forEach(x => { if (!all && !ids.has(x.plan)) return; const v = Number(x.amount) || 0, d = x.rday;
    if (x.kind === 'chq') addToGroupTotals(A, d, x.st === 'ok' ? { chq: v } : x.st === 'bounce' ? { bounce: v } : { chqw: v }); else if (x.st === 'ok') addToGroupTotals(A, d, x.kind === 'card' ? { card: v } : x.kind === 'arc' ? { arc: v } : { cash: v }); });
  const rf = await db.prepare(`SELECT plan, amount, paidAt FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(getTehranDayStartIso(q.from), getTehranDayStartIso(addDays(1, q.to))).all();
  rf.results.forEach(x => { if (!all && !ids.has(x.plan)) return; addToGroupTotals(A, toTehranDayOrBlank(x.paidAt), { ref: Number(x.amount) || 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
MANAGEMENT_REPORTS.paym = async (db, q) => {
  await initCardReaders(db); const T = {}; (await db.prepare(`SELECT id, name FROM fin_bank WHERE kind='pos'`).all()).results.forEach(b => { T[b.id] = b.name; });
  const L = (await loadPaymentsInRange(db, q)).filter(x => x.st === 'ok'), K = {}, TM = {}, PT = {}, one = createSharedChequeCounter();
  L.forEach(x => { const v = Number(x.amount) || 0, n = one(x); addToGroupTotals(K, x.kind, { n, sum: v }); if (x.kind === 'card') addToGroupTotals(TM, x.pos ? (T[x.pos] || 'کارتخوان حذف‌شده') : 'بدون کارتخوان', { n: 1, sum: v }); addToGroupTotals(PT, x.part === 'p' ? 'پروتز' : x.part === 's' ? 'جراحی' : 'سایر', { n, sum: v }); });
  return { kinds: Object.values(K), pos: Object.values(TM), parts: Object.values(PT) };
};
MANAGEMENT_REPORTS.ar = async (db, q) => { /* fx5: same balance as debtors (listDebtorsAndCreditors); fa1 G: every debtor of that list (paper files too), so «طلب کل» is its sum */
  const P = filterReportPlans(await loadPlansForReports(db), q.f), td = tehranDay(), M = {}; P.forEach(p => { M[p.id] = p; });
  const { debt } = await listDebtorsAndCreditors(db, 'manager');
  const B = [['0', 'تا ۳۰ روز', 30], ['1', '۳۱ تا ۹۰ روز', 90], ['2', '۹۱ تا ۱۸۰ روز', 180], ['3', '۱۸۱ تا ۳۶۵ روز', 365], ['4', 'بیش از یک سال', 1e9]], A = {}, D = {};
  debt.forEach(x => { const p = M[x.id]; if (!p) return; const owe = x.rest, age = getElapsedDaysBetween(p.ca || p.c, new Date().toISOString()) || 0, b = B.find(y => age <= y[2]);
    addToGroupTotals(A, b[0], { n: 1, owe, chq: x.wait || 0, tot: x.total }); addToGroupTotals(D, p.doc || 'نامشخص', { n: 1, owe }); });
  return { rows: B.map(([k, l]) => Object.assign({ k, l, n: 0, owe: 0, chq: 0, tot: 0 }, A[k] || {}, { l })), byDoc: Object.values(D), today: td };
};
MANAGEMENT_REPORTS.chq = async (db, q) => {
  /* the cheques of these due days, whatever became of them */
  await initJointPayments(db); const td = tehranDay(), L = (await db.prepare("SELECT kind, amount, due, st, grp FROM pays WHERE st<>'del' AND kind='chq' AND due>=? AND due<=? ORDER BY at").bind(q.from, q.to).all()).results, A = {}, one = createSharedChequeCounter();
  L.forEach(x => { const v = Number(x.amount) || 0, n = one(x), s = x.st === 'ok' ? 'ok' : x.st === 'bounce' ? 'bounce' : 'wait'; addToGroupTotals(A, x.due, { n, sum: v, [s + 'n']: n, [s]: v, latn: s === 'wait' && x.due < td ? n : 0, lat: s === 'wait' && x.due < td ? v : 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), today: td };
};
MANAGEMENT_REPORTS.refund = async (db, q) => {
  const r = (await db.prepare(`SELECT amount, st, at, paidAt, method FROM refunds WHERE at>=? AND at<?`).bind(getTehranDayStartIso(q.from), getTehranDayStartIso(addDays(1, q.to))).all()).results, A = {}, M = {}, ML = { cash: 'نقد', card: 'کارت', bank: 'واریز به حساب' };
  r.forEach(x => { const v = Number(x.amount) || 0, pd = x.st === 'paid'; addToGroupTotals(A, toTehranDayOrBlank(x.at), { n: 1, sum: v, paid: pd ? v : 0, paidn: pd ? 1 : 0, open: x.st === 'open' ? v : 0, openn: x.st === 'open' ? 1 : 0, days: pd ? (getElapsedDaysBetween(x.at, x.paidAt) || 0) : 0 });
    if (pd) addToGroupTotals(M, ML[x.method] || x.method || 'نامشخص', { n: 1, sum: v }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), methods: Object.values(M) };
};
MANAGEMENT_REPORTS.settle = async (db, q) => {
  const P = filterReportPlans(await loadPlansForReports(db), q.f).filter(p => p.sf && isDayInRange(toTehranDayOrBlank(p.sf), q)), D = {};
  const T = { fin: P.length, up: 0, upv: 0, dn: 0, dnv: 0, pend: 0, pendv: 0, same: 0 };
  P.forEach(p => { const x = D[p.doc] || (D[p.doc] = { doc: p.doc || 'نامشخص', fin: 0, up: 0, upv: 0, dn: 0, dnv: 0, pend: 0 }); x.fin++;
    if (p.diff > 0) { T.up++; T.upv += p.diff; x.up++; x.upv += p.diff; } else if (p.diff < 0) { T.dn++; T.dnv += -p.diff; x.dn++; x.dnv += -p.diff; } else T.same++;
    if (p.settle === 'pending') { T.pend++; T.pendv += p.diff - p.sd /* still open, as in reception's list */; x.pend++; } });
  return { tot: T, byDoc: Object.values(D) };
};
MANAGEMENT_REPORTS.pl = async (db, q) => {
  const A = {}, C = {};
  (await loadPaymentsInRange(db, q)).forEach(x => { if (x.st !== 'ok') return; addToGroupTotals(A, x.rday, { got: Number(x.amount) || 0 }); });
  (await db.prepare(`SELECT amount, paidAt FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(getTehranDayStartIso(q.from), getTehranDayStartIso(addDays(1, q.to))).all()).results.forEach(x => addToGroupTotals(A, toTehranDayOrBlank(x.paidAt), { ref: Number(x.amount) || 0 }));
  (await db.prepare(`SELECT day, cat, amount FROM exp WHERE del=0 AND day>=? AND day<=?`).bind(q.from, q.to).all()).results.forEach(x => { const v = Number(x.amount) || 0; addToGroupTotals(A, x.day, { exp: v, ['e_' + x.cat]: v }); addToGroupTotals(C, x.cat, { sum: v, n: 1 }); });
  /* fa1 F: signed, not ABS — a fixture given back (the positive 'use' row of a session edit / correction, or a patient's 'ret') lowers the material cost;
     the same rows and the same rule as «مالی» (netMaterialReturns), so the two pages give one number */
  try { netMaterialReturns((await prepareMaterialMovesQuery(db, q.from, q.to).all()).results, q.from).rows.forEach(x => addToGroupTotals(A, x.day, { mat: x.cost || 0 })); } catch (e) { }
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), cats: Object.values(C) };
};
async function loadInvoicesInRange(db, q) {
  await initInvoiceLinkColumns(db); return (await db.prepare(`SELECT day, lines, total, discC, discD, parts, net, fees FROM fin_inv WHERE st='ok' AND day>=? AND day<=?`).bind(q.from, q.to).all()).results;
}
MANAGEMENT_REPORTS.svcrev = async (db, q) => {
  const S = {}, D = {};
  /* «dd» = the part of the doctor's share that went to the patient as a discount (fee − feeNet): nobody's income, so the clinic's share «cl» is the
     amount less the share the doctor gets and less that discount (before the clinic's own discount, which is on the whole invoice). A line taken back by a
     correction in a closed period has all of them with minus. By doctor, a clinic-income line with a share: the work and the share are the doctor's, the
     patient's amount the clinic's */
  const row = (qty, amt, fee, dd, n) => ({ qty, amt, fee, dd, cl: amt - fee - dd, n });
  (await loadInvoicesInRange(db, q)).forEach(x => (parseJsonOr(x.lines, []) || []).forEach(l => { const qty = Number(l.qty) || 0, amt = Number(l.amt) || 0, fee = Number(l.feeNet != null ? l.feeNet : l.fee) || 0, dd = (l.feeNet != null ? Number(l.fee) || 0 : fee) - fee, doc = l.sp && l.spn, clinic = l.pname || 'کلینیک';
    addToGroupTotals(S, l.name || l.svc || 'نامشخص', row(qty, amt, fee, dd, 1)); addToGroupTotals(D, doc || clinic, row(qty, doc ? 0 : amt, fee, dd, 1)); if (doc && amt) addToGroupTotals(D, clinic, row(0, amt, 0, 0, 0)); }));
  return { rows: Object.values(S), byDoc: Object.values(D) };
};
MANAGEMENT_REPORTS.disc = async (db, q) => {
  const A = {}; (await loadInvoicesInRange(db, q)).forEach(x => addToGroupTotals(A, x.day, { n: 1, total: x.total, discC: x.discC, discD: x.discD, parts: x.parts, net: x.net, fees: x.fees, dn: (Number(x.discC) || 0) + (Number(x.discD) || 0) ? 1 : 0 }));
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
