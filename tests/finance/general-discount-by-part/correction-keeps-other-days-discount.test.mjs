// correction-keeps-other-days-discount.test.mjs (the page's own count + server): a surgery day that also holds the impression of two crowns is corrected to fewer implants. The surgery share
// of the general discount stays where it was: the untouched surgery day before it, the shares of its doctor and a closed period do not change, and the corrected day keeps the share of
// the two crowns that were made. Run: WORKER=<bundle> node correction-keeps-other-days-discount.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, T4 = ['UR6', 'UR5', 'UR4', 'UL4'], mil = x => Math.round(Number(x || 0) / 1e3) / 1e3, imp = K => ({ imp: Object.fromEntries(K.map(k => [k, {}])) });
const plan = gdw => d => { d.brand = 'ko'; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T4; d.s.crw.sel = T4; d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1000000', hlc: '1', hlm: 'c' });
  d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdm: 'p', gdv: '10', gdw, gdwhy: 'آزمون' }; const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const sync = async () => { await h.call('accountant', 'finSync', {}); await new Promise(r => setTimeout(r, 300)) }, lock = day => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } });
const days = id => h.sql(`select id, day, net, gdT, cr from fin_inv where plan='${id}' and st='ok' order by day, no`).map(v => ({ day: v.day, net: mil(v.net), gd: mil(v.gdT), cr: v.cr ? JSON.parse(v.cr).day : '', share: mil(h.sql(`select coalesce(sum(l.cr-l.dr),0) a from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='2103' and d.ref='${v.id}'`)[0].a) }));
const books = id => mil(h.sql(`select coalesce(sum(dr-cr),0) b from fin_line where live=1 and acc='1106' and party='p:${id}'`)[0].b), cost = id => mil(w.row(id).sg.actual), sumGd = id => mil(days(id).reduce((a, v) => a + v.gd, 0) * 1e6);
const surgery = async (id, K, fin) => { h.sql(`update plans set queue='surgery' where id='${id}'`); const x = await w.record(id, imp(K), fin, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); if (!x.r.ok) throw new Error(JSON.stringify(x.r)); if (w.row(id).settle === 'pending') await h.must('staff', 'settleDone', { id, pays: [], later: 1, by: 'منشی' }) };
const crowns = async (id, K) => { await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون' }); const pt = Object.fromEntries(K.map(k => [k, 'a'])); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); const r = await h.call('surgery', 'prosSess', { id, work: 'impr', ty: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, result: '', note: '', by: 'پزشک', sendId: uuid(), noLabAck: 1, payAck: 'آزمون', force: true }); if (!r.ok) throw new Error(JSON.stringify(r)); await sync() };
try {
  await sync(); h.sql("update fin_svc set price=10500000 where name='قالبگیری پایه'");
  for (const [t, gdw, closed] of [['the clinic bears it', 'c', 0], ['both bear it', 't', 0], ['the doctor bears it', 'd', 0], ['the first day is in a closed period', 'c', 1]]) {
    const id = await w.file('بیمار روز مشترک', plan(gdw)); await surgery(id, T4.slice(0, 2), false); await sync();
    { const L = JSON.parse(h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`)[0].lines); for (const l of L.filter(l => l.cat === 's')) for (const p of h.sql('select id from fin_payee')) h.sql(`insert or replace into fin_fee (svc,payee,amount) values ('${l.svc}','${p.id}',4000000)`) }
    const day1 = h.today(); await h.travel(1); if (closed) await lock(day1); await surgery(id, T4.slice(2), true); await sync(); await crowns(id, T4.slice(0, 2)); const before = days(id), first = before[0];
    const q = await w.correct(id, 2, imp([T4[2]])); ok(q.ok, t + ': the second day is corrected to one implant', q); await sync(); const D = days(id);
    ok(JSON.stringify(D[0]) === JSON.stringify(first), t + ': the invoice of the first day and the share of its doctor are as they were', { first, now: D[0] });
    ok(!D.some(v => v.cr === day1), t + ': no difference is written for the first day', D); ok(D[1].gd === 2.1, t + ': the corrected day holds the discount of its two crowns', D);
    ok(Math.abs(books(id) + 9.45 - cost(id)) < .002, t + ': the books and the crown still to be made, with its own discount, are the cost of the file', { books: books(id), cost: cost(id) });
    if (!closed) { const r = await w.correct(id, 2, imp(T4.slice(2))); ok(r.ok, t + ': the implant is put back', r); await sync(); ok(JSON.stringify(days(id)) === JSON.stringify(before), t + ': and both days are what they were', { before, now: days(id) }) }
    if (closed) await lock('') }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
