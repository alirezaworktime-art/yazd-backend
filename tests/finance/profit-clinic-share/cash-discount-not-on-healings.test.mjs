// cash-discount-not-on-healings.test.mjs (server): the 5% cash discount of a day with healings, on the rows of «عملکرد مالی هر پزشک و همکار» (accountant «سود»).
// The healings get no cash discount, so none of it is taken off their doctor's row: it is on the services it was taken of (the base in the invoice's cd).
// 4 fixtures, 3 healings of 1,000,000 as a cost and one uncovery; reception gives 5% cash on the file.
// 1) the discount is on the surgery services by amount, nothing on the healings; the column adds up to the discount of the invoice
// 2) a general discount beside it is not on the healings either; one more discount of the clinic typed on the invoice is on every line
// 3) an invoice of a plan whose cash discount covers the healings (agreed before the healing mark): on them too, as its base says
// Run: node scripts/run-test.mjs tests/finance/profit-clinic-share/cash-discount-not-on-healings.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => String(JSON.stringify(x)).slice(0, 900), M = 1e6, BASES = ['UR3', 'UR1', 'UL1', 'UL3'];
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), td = h.today(), sum = (A, f) => A.reduce((a, x) => a + (Number(f(x)) || 0), 0), total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
try {
  await h.must('accountant', 'finCatalog', {});
  const nm = 'بیمار هیلینگ و نقدی', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  /* the plan: four bases, the healing marked as a cost of 1,000,000 */
  const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); Object.assign(d.pay, { unc: '', exact: 1 }); d.s.imp.sel = []; d.s.ovd = { ...d.s.ovd, sel: ['U:4'] }; d.s.imp.ip = { ...d.s.imp.ip, ioh: '1,000,000', hlc: '1' };
  h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${id}'`);
  await h.must('staff', 'payAdd', { id, pid: 'p-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total(id), by: 'م', note: '' }, sendId: uuid() });
  await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', td, tk.id); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'م' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.surgSave[0].req.id).join(id)), s = q.session; delete q.action; s.at = new Date(Date.now() + h.off() * 864e5).toISOString();
  s.st = {}; s.fu = []; s.s.ext.sel = []; s.s.imp = { ...s.s.imp, sel: [], jc: {} }; s.s.ovd = { ...s.s.ovd, sel: ['U:4', ...BASES] }; s.imp = {}; BASES.forEach((k, i) => { s.imp[k] = { b: 'IZEN', sys: '', g: 'ko', d: '4', l: '10', ht: i < 3 ? 'heal' : 'cover', hs: '', rs: 'new' }; });
  Object.assign(s, { ucv: 1, hlr: 1, hl: 3, hlm: 'c' }); await h.must('surgery', 'surgSave', { ...q, sendId: uuid(), finish: true, pm: 1, cnt: 2, exact: 1, planned: total(id), actual: 43 * M });
  await h.must('staff', 'm52SurgDisc', { id, op: 'on', by: 'منشی' }); await h.must('accountant', 'finSync', {});
  const V = h.sql("select * from fin_inv where st='ok'"), v = V[0] || {}, L = JSON.parse(v.lines || '[]'), cd = JSON.parse(v.cd || '{}'), healing = l => /هیلینگ/.test(l.name), of = (n, f) => sum(L.filter(l => l.pname === n && f(l)), l => l.amt);
  const names = [...new Set(L.map(l => l.pname))], doc = (L.find(healing) || {}).pname, work = sum(L.filter(l => !healing(l)), l => l.amt), heal = sum(L.filter(healing), l => l.amt);
  const read = async () => { const p = await h.must('accountant', 'finProfit', { from: td, to: td }), disc = n => (p.docs.find(x => x.name === n) || {}).disc; return { p, disc, near: (n, a) => Math.abs(disc(n) - a) <= L.length } };
  const set = x => h.sql(`update fin_inv set ${Object.entries(x).map(([k, y]) => k + '=' + (typeof y === 'number' ? y : "'" + JSON.stringify(y) + "'")).join(', ')} where id='${v.id}'`);
  ok(V.length === 1 && heal === 3 * M && names.length === 2 && cd.a > 0 && cd.b === work && v.discC === cd.a && L.every(l => l.cat === 's'), 'the invoice: healings of 3,000,000 beside the services of two persons, the cash discount taken of the services only', { cd, discC: v.discC, work, heal, names });
  // ---- 1
  let r = await read(); ok(names.every(n => r.near(n, cd.a * of(n, l => !healing(l)) / work)), '1 the discount is on the services by amount, nothing on the healings', [names, r.p.docs, cd]);
  ok(sum(r.p.docs, x => x.disc) === cd.a && sum(r.p.docs, x => x.share) === sum(r.p.rows, x => x.rev - x.disc - x.fees), '1 the column adds up to the discount of the invoice and to «سود هر بیمار»', r.p.docs);
  // ---- 2
  set({ discC: cd.a + 2 * M, gdT: 2 * M, cd: { ...cd, b: work - 2 * M } }); r = await read();
  ok(names.every(n => r.near(n, (cd.a + 2 * M) * of(n, l => !healing(l)) / work)) && sum(r.p.docs, x => x.disc) === cd.a + 2 * M, '2 a general discount of 2,000,000 beside it: not on the healings either', [names, r.p.docs]);
  set({ discC: cd.a + 3 * M }); r = await read();
  ok(names.every(n => r.near(n, (cd.a + 2 * M) * of(n, l => !healing(l)) / work + M * of(n, () => true) / (work + heal))) && sum(r.p.docs, x => x.disc) === cd.a + 3 * M, '2 1,000,000 more typed on the invoice: on every line', [names, r.p.docs]);
  // ---- 3
  h.sql(`update fin_inv set gdT=null where id='${v.id}'`); set({ discC: cd.a, cd: { ...cd, b: work + heal } }); r = await read();
  ok(names.every(n => r.near(n, cd.a * of(n, () => true) / (work + heal))) && sum(r.p.docs, x => x.disc) === cd.a && r.disc(doc) > 0, '3 a cash discount that was taken of the healings too is on them', [names, r.p.docs]);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
