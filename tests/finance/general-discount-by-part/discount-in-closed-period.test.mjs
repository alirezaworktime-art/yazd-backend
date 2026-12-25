// discount-in-closed-period.test.mjs (the page's own count + server): the consultant's general discount on the invoices by plan part, with surgery sessions corrected after the
// accounting period of their day was closed. What the books hold of the discount (the recorded invoices and the differences posted for closed days) stays the surgery share, whichever
// day lost its work or got more, so all the invoices together are the surgery work of the patient's file, to the toman; a discount the plan no longer has goes with the next
// correction. A closed day's own invoice never changes. Run: WORKER=<bundle> node discount-in-closed-period.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
import { uuid } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w, T = ['UR6', 'UR5'];
const plan = d => { d.brand = 'ko'; d.pay = { opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000', gdv: '10', gdm: 'p', gdw: 'c', gdwhy: 'آزمون' }; Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = T; d.s.crw.sel = T; d.s.ext.price = '2000000'; if (d.s.imp.ip) delete d.s.imp.ip.hlc;
  const g = w.run(d => generalDiscountAmounts(calcPlanTotals(getPlanView(fromDoc('x', d), 1))), d); Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) };
const invs = id => h.sql(`select id, day, net, total, discC, gdT, cr, by from fin_inv where plan='${id}' and st='ok' order by day, no`), sum = (V, k) => V.reduce((a, v) => a + (Number(v[k]) || 0), 0);
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='inv'`)[0].b) || 0;
const lock = day => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: day } });
/* the correction of session n to the work x, sent with the amounts of all the sessions as the page counts them */
const fix = async (id, n, x) => { const S = w.row(id).sg.sessions, s = JSON.parse(JSON.stringify(S[n - 1])), q = w.sheet(id, x, { prev: S.slice(0, n - 1), at: s.at }).ses; Object.assign(s, { s: q.s, imp: q.imp }); const L = S.slice(); L[n - 1] = s; const a = w.amounts(id, L);
  return h.must('manager', 'surgFix', { id, n, session: s, actual: a.actual, prs: a.prs, cnt: 1, exact: 1, by: 'مدیر', sendId: uuid() }) };
const agree = (id, gd, t, recorded) => { const V = invs(id), sg = w.row(id).sg, own = V.filter(v => !v.cr).map(v => [v.day, v.total, v.discC, v.net]);
  ok(sum(V, 'net') === sg.actual - sg.prs && owed(id) === sum(V, 'net') && sum(V, 'gdT') === gd && (!recorded || JSON.stringify(own) === JSON.stringify(recorded)), t, { net: sum(V, 'net'), file: sg.actual - sg.prs, owed: owed(id), gd: sum(V, 'gdT'), want: gd, V }); return own };
try {
  await h.call('accountant', 'finSync', {});
  const id = await w.file('بیمار دو روز جراحی', plan), g = w.row(id).d.pay, dS = Number(g.gdS); ok(dS > 0 && Number(g.gdP) > 0, 'a plan with ten percent off, a share on each part', g);
  let a = await w.record(id, { imp: { UR6: {} }, crw: ['UR6'] }, false); await h.travel(1); await h.call('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); if (w.row(id).queue !== 'surgery') await w.toSurgery(id);
  let b = await w.record(id, { imp: { UR5: {} }, crw: ['UR5'] }, true, { at: new Date(Date.now() + h.off() * 864e5).toISOString() }); ok(a.r.ok && b.r.ok && w.row(id).sg.actual === w.row(id).total, 'surgery of two days, as planned', { a: a.r, b: b.r, actual: w.row(id).sg.actual, total: w.row(id).total });
  const own = agree(id, dS, 'the two invoices are the surgery part of the plan, with the surgery share of the discount'); const day = h.today(); await h.travel(2); await lock(day);
  await fix(id, 1, { ext: ['UR6'] }); agree(id, dS, 'closed: the first day lost its implant — its discount goes to the other day, the books are the surgery work of the file', own);
  await fix(id, 1, { imp: { UR6: {} }, crw: ['UR6'] }); agree(id, dS, 'closed: the implant is back — the same again', own);
  await fix(id, 2, { imp: { UR5: {}, UR4: {} }, crw: ['UR5', 'UR4'] }); agree(id, dS, 'closed: one implant more on the second day — the surgery share is not taken twice, nor the crowns\' share', own);
  /* the plan agreed again without the discount */
  const d = w.row(id).d; ['gdv', 'gdAmt', 'gdS', 'gdP'].forEach(k => { d.pay[k] = '' }); w.put(id, 'data', d);
  await fix(id, 2, { imp: { UR5: {} }, crw: ['UR5'] }); await fix(id, 1, { imp: { UR6: {}, UR4: {} }, crw: ['UR6'] }); agree(id, 0, 'closed: the plan no longer has the discount — a correction of each day leaves none in the books', own);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
