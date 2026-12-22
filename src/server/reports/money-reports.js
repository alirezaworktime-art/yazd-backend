/* ---- money ---- */
/* fa1 G: the payments of paper files (kind 'arc', dated on their real day) are receipts like the others — the same rows as «مالی» (m1Rep) and the dashboard */
async function mrPays(db, q) {
  await rcmInit(db); return (await db.prepare(`SELECT plan, kind, part, amount, due, st, at, pos, grp FROM pays WHERE st<>'del' AND ((kind NOT IN ('chq','tr') AND at>=? AND at<?) OR (kind='chq' AND due>=? AND due<=?))`).bind(tehStart(q.from), tehStart(addDays(1, q.to)), q.from, q.to).all()).results;
}
/* one cheque for two files is two rows with the same grp: counted once (as in cashDay), its shares summed */
const mrOnce = () => { const S = new Set(); return x => { if (x.kind !== 'chq' || !x.grp) return 1; if (S.has(x.grp)) return 0; S.add(x.grp); return 1; }; };
MR.rev = async (db, q) => {
  const P = mrFilt(await mrPlans(db), q.f), ids = new Set(P.map(p => p.id)), all = !q.f || (!q.f.doc && !q.f.brand), A = {};
  P.forEach(p => { const d = mrDay(p.ca); if (p.conf && mrIn(d, q)) mrAdd(A, d, { val: p.t, conf: 1 }); if (p.pv != null && mrIn(p.cd, q)) mrAdd(A, p.cd, { val: p.pv, conf: 1 }); });
  (await mrPays(db, q)).forEach(x => { if (!all && !ids.has(x.plan)) return; const v = Number(x.amount) || 0, d = x.kind === 'chq' ? x.due : mrDay(x.at);
    if (x.kind === 'chq') mrAdd(A, d, x.st === 'ok' ? { chq: v } : x.st === 'bounce' ? { bounce: v } : { chqw: v }); else if (x.st === 'ok') mrAdd(A, d, x.kind === 'card' ? { card: v } : x.kind === 'arc' ? { arc: v } : { cash: v }); });
  const rf = await db.prepare(`SELECT plan, amount, paidAt FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(tehStart(q.from), tehStart(addDays(1, q.to))).all();
  rf.results.forEach(x => { if (!all && !ids.has(x.plan)) return; mrAdd(A, mrDay(x.paidAt), { ref: Number(x.amount) || 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
MR.paym = async (db, q) => {
  await posInit(db); const T = {}; (await db.prepare(`SELECT id, name FROM fin_bank WHERE kind='pos'`).all()).results.forEach(b => { T[b.id] = b.name; });
  const L = (await mrPays(db, q)).filter(x => x.st === 'ok'), K = {}, TM = {}, PT = {}, one = mrOnce();
  L.forEach(x => { const v = Number(x.amount) || 0, n = one(x); mrAdd(K, x.kind, { n, sum: v }); if (x.kind === 'card') mrAdd(TM, x.pos ? (T[x.pos] || 'کارتخوان حذف‌شده') : 'بدون کارتخوان', { n: 1, sum: v }); mrAdd(PT, x.part === 'p' ? 'پروتز' : x.part === 's' ? 'جراحی' : 'سایر', { n, sum: v }); });
  return { kinds: Object.values(K), pos: Object.values(TM), parts: Object.values(PT) };
};
MR.ar = async (db, q) => { /* fx5: same balance as debtors (fx4Lists); fa1 G: every debtor of that list (paper files too), so «طلب کل» is its sum */
  const P = mrFilt(await mrPlans(db), q.f), td = tehranDay(), M = {}; P.forEach(p => { M[p.id] = p; });
  const { debt } = await fx4Lists(db, 'manager');
  const B = [['0', 'تا ۳۰ روز', 30], ['1', '۳۱ تا ۹۰ روز', 90], ['2', '۹۱ تا ۱۸۰ روز', 180], ['3', '۱۸۱ تا ۳۶۵ روز', 365], ['4', 'بیش از یک سال', 1e9]], A = {}, D = {};
  debt.forEach(x => { const p = M[x.id]; if (!p) return; const owe = x.rest, age = mrDays(p.ca || p.c, new Date().toISOString()) || 0, b = B.find(y => age <= y[2]);
    mrAdd(A, b[0], { n: 1, owe, chq: x.wait || 0, tot: x.total }); mrAdd(D, p.doc || 'نامشخص', { n: 1, owe }); });
  return { rows: B.map(([k, l]) => Object.assign({ k, l, n: 0, owe: 0, chq: 0, tot: 0 }, A[k] || {}, { l })), byDoc: Object.values(D), today: td };
};
MR.chq = async (db, q) => {
  const td = tehranDay(), L = (await mrPays(db, q)).filter(x => x.kind === 'chq'), A = {}, one = mrOnce();
  L.forEach(x => { const v = Number(x.amount) || 0, n = one(x), s = x.st === 'ok' ? 'ok' : x.st === 'bounce' ? 'bounce' : 'wait'; mrAdd(A, x.due, { n, sum: v, [s + 'n']: n, [s]: v, latn: s === 'wait' && x.due < td ? n : 0, lat: s === 'wait' && x.due < td ? v : 0 }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), today: td };
};
MR.refund = async (db, q) => {
  const r = (await db.prepare(`SELECT amount, st, at, paidAt, method FROM refunds WHERE at>=? AND at<?`).bind(tehStart(q.from), tehStart(addDays(1, q.to))).all()).results, A = {}, M = {}, ML = { cash: 'نقد', card: 'کارت', bank: 'واریز به حساب' };
  r.forEach(x => { const v = Number(x.amount) || 0, pd = x.st === 'paid'; mrAdd(A, mrDay(x.at), { n: 1, sum: v, paid: pd ? v : 0, paidn: pd ? 1 : 0, open: x.st === 'open' ? v : 0, openn: x.st === 'open' ? 1 : 0, days: pd ? (mrDays(x.at, x.paidAt) || 0) : 0 });
    if (pd) mrAdd(M, ML[x.method] || x.method || 'نامشخص', { n: 1, sum: v }); });
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), methods: Object.values(M) };
};
MR.settle = async (db, q) => {
  const P = mrFilt(await mrPlans(db), q.f).filter(p => p.sf && mrIn(mrDay(p.sf), q)), D = {};
  const T = { fin: P.length, up: 0, upv: 0, dn: 0, dnv: 0, pend: 0, pendv: 0, same: 0 };
  P.forEach(p => { const x = D[p.doc] || (D[p.doc] = { doc: p.doc || 'نامشخص', fin: 0, up: 0, upv: 0, dn: 0, dnv: 0, pend: 0 }); x.fin++;
    if (p.diff > 0) { T.up++; T.upv += p.diff; x.up++; x.upv += p.diff; } else if (p.diff < 0) { T.dn++; T.dnv += -p.diff; x.dn++; x.dnv += -p.diff; } else T.same++;
    if (p.settle === 'pending') { T.pend++; T.pendv += p.diff; x.pend++; } });
  return { tot: T, byDoc: Object.values(D) };
};
MR.pl = async (db, q) => {
  const A = {}, C = {};
  (await mrPays(db, q)).forEach(x => { if (x.st !== 'ok') return; mrAdd(A, x.kind === 'chq' ? x.due : mrDay(x.at), { got: Number(x.amount) || 0 }); });
  (await db.prepare(`SELECT amount, paidAt FROM refunds WHERE st='paid' AND paidAt>=? AND paidAt<?`).bind(tehStart(q.from), tehStart(addDays(1, q.to))).all()).results.forEach(x => mrAdd(A, mrDay(x.paidAt), { ref: Number(x.amount) || 0 }));
  (await db.prepare(`SELECT day, cat, amount FROM exp WHERE del=0 AND day>=? AND day<=?`).bind(q.from, q.to).all()).results.forEach(x => { const v = Number(x.amount) || 0; mrAdd(A, x.day, { exp: v, ['e_' + x.cat]: v }); mrAdd(C, x.cat, { sum: v, n: 1 }); });
  /* fa1 F: signed, not ABS — a fixture given back (the positive 'use' row of a session edit / correction, or a patient's 'ret') lowers the material cost;
     the same rows and the same rule as «مالی» (invMatNet, inventory/016), so the two pages give one number */
  try { invMatNet((await invMatQ(db, q.from, q.to).all()).results, q.from).rows.forEach(x => mrAdd(A, x.day, { mat: x.cost || 0 })); } catch (e) { }
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })), cats: Object.values(C) };
};
async function mrInv(db, q) {
  await finInit(db); return (await db.prepare(`SELECT day, lines, total, discC, discD, parts, net, fees FROM fin_inv WHERE st<>'void' AND day>=? AND day<=?`).bind(q.from, q.to).all()).results;
}
MR.svcrev = async (db, q) => {
  const S = {}, D = {};
  (await mrInv(db, q)).forEach(x => (parse(x.lines, []) || []).forEach(l => { const amt = Number(l.amt) || 0, fee = Number(l.feeNet != null ? l.feeNet : l.fee) || 0;
    mrAdd(S, l.name || l.svc || 'نامشخص', { qty: Number(l.qty) || 0, amt, fee, n: 1 }); mrAdd(D, (l.sp && l.spn) || l.pname || 'کلینیک' /* td4 #8: a clinic-income line is its doctor's */, { qty: Number(l.qty) || 0, amt, fee, n: 1 }); }));
  return { rows: Object.values(S), byDoc: Object.values(D) };
};
MR.disc = async (db, q) => {
  const A = {}; (await mrInv(db, q)).forEach(x => mrAdd(A, x.day, { n: 1, total: x.total, discC: x.discC, discD: x.discD, parts: x.parts, net: x.net, fees: x.fees, dn: (Number(x.discC) || 0) + (Number(x.discD) || 0) ? 1 : 0 }));
  return { rows: Object.values(A).map(x => Object.assign(x, { day: x.k })) };
};
