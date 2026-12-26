// crown-day-takes-rest-of-discount.test.mjs (the page's own count + server): a general discount larger than the surgery work done takes from the crowns too (the prosthesis share of the
// file's cost is cut by it), so the automatic invoice of the crowns' day holds that rest of the surgery share: the invoices and the ledger are the cost of the file. The surgery corrected,
// or another implant and its crown recorded later: nothing of the discount is lost and nothing given twice, and the cash discount is of the surgery work left. A surgery that is in no invoice
// (recorded in a closed period) keeps its discount off the crowns. Run: WORKER=<bundle> node crown-day-takes-rest-of-discount.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, T4 = ['UR6', 'UR5', 'UR4', 'UL4'], CROWN = 10500000, nm = 'بیمار روکش';
const plan = pay => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T4; d.s.crw.sel = T4; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000', hlc: '1', hlm: 'c' });
  d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdw: 'c', gdwhy: 'آزمون', ...pay }; const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const imp = (...K) => ({ imp: Object.fromEntries(K.map(k => [k, {}])) }), at = () => new Date(Date.now() + h.off() * 864e5).toISOString();
const invs = id => h.sql(`select no, day, net, gdT, cd from fin_inv where plan='${id}' and st='ok' order by day, no`), owed = id => Number(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b);
/* open: the crowns charged in the file and not made yet, less their own part of the discount */
const agree = (id, t, cost, open = 0) => { const a = w.row(id).sg.actual, x = { cost: a, invoices: Number(w.net(id)) + open, ledger: owed(id) + open, V: invs(id) }; ok(x.invoices === a && x.ledger === a && (cost === undefined || a === cost), t, x) };
const surgery = async (id, K, finish = true) => { const x = await w.record(id, imp(...K), finish, { at: at() }); if (!x.r.ok) throw new Error('surgSave ' + JSON.stringify(x.r)); if (w.row(id).settle === 'pending') await h.must('staff', 'settleDone', { id, pays: [], later: 1, by: 'منشی' }) };
/* the impression of the crowns K: its service stands for the crown, at the crown's price */
const crowns = async (id, ...K) => { const pt = Object.fromEntries(K.map(k => [k, 'a'])); await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.appt(id, nm, 'impr', h.today(), '', '11:20');
  await h.must('surgery', 'prosSess', { id, aid: h.appts(id).slice(-1)[0].id, work: 'impr', result: '', note: '', by: 'پزشک', ty: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: uuid() }); await h.call('accountant', 'finSync', {}); await new Promise(r => setTimeout(r, 500)) };
const again = async id => { h.sql(`update plans set queue='surgery' where id='${id}'`) };
try {
  await h.call('accountant', 'finSync', {}); h.sql(`update fin_svc set price=${CROWN} where name='قالبگیری پایه'`); const P33 = { gdm: 'p', gdv: '33' };
  for (const [t, pay, one, four] of [['33%', P33, 3235000, 72340000], ['33%, 100% cash', { ...P33, cs: '100', disc: '5' }, 3235000, 70330000], ['a discount of 29,000,000', { gdm: 'a', gdv: '29000000' }, 6455882, 77000000], ['33% off the doctors and the clinic', { ...P33, gdw: 't' }, 3235000, 72340000], ['10%, less than the work', { gdm: 'p', gdv: '10' }, 19450000, 95800000]]) {
    const id = await w.file(nm, plan(pay)); await surgery(id, ['UR6']); await h.travel(1); await crowns(id, 'UR6'); agree(id, t + ': one implant of four and its crown are the cost of the file', one);
    let q = await w.correct(id, 1, imp('UR6', 'UR5')); ok(q.ok, t + ': the surgery corrected to two implants', q); await crowns(id, 'UR5'); agree(id, t + ': two implants, two crowns');
    q = await w.correct(id, 1, imp(...T4)); await crowns(id, 'UR4', 'UL4'); agree(id, t + ': the whole plan', four) }
  { const id = await w.file(nm, plan({ ...P33, cs: '100', disc: '5' })); await surgery(id, ['UR6']); await h.travel(1); await crowns(id, 'UR6'); const own = JSON.stringify(invs(id)); await h.travel(1); await again(id); await surgery(id, ['UR5']); agree(id, 'an implant after the first crown: the discount is given once', 25760000, CROWN * .67);
    ok(own === JSON.stringify(invs(id).slice(0, 2)), 'the invoices before it are as they were', invs(id)); await h.travel(1); await crowns(id, 'UR5'); agree(id, 'and its crown', 25760000) }
  /* corrected back to one implant: what the surgery lets go goes to the crown, and what the crown held above its share comes back; with those days in a closed period too */
  for (const shut of [0, 1]) { const id = await w.file(nm, plan(P33)); await surgery(id, T4); await h.travel(1); await crowns(id, 'UR6'); const own = JSON.stringify(invs(id)); if (shut) { await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: h.today() } }); await h.travel(1) }
    const q = await w.correct(id, 1, imp('UR6')); ok(q.ok, 'four implants corrected to one after the first crown', q); agree(id, 'the invoices are the cost of the file' + (shut ? ', closed period' : ''), 3235000); if (shut) { ok(own === JSON.stringify(invs(id).slice(0, 2)), 'the invoices of the closed days are as they were', invs(id)); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: '' } }) } }
  /* a surgery that is in no invoice */
  { const id = await w.file(nm, plan({ gdm: 'p', gdv: '10' })); await h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: h.today() } }); await surgery(id, ['UR6']); ok(!invs(id).length, 'surgery recorded in a closed period: no invoice', invs(id)); await h.travel(1); await crowns(id, 'UR6');
    const V = invs(id); ok(V.length === 1 && Number(V[0].gdT) === CROWN / 10, 'the crown has only its own share of the discount', V) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
