// file-cost-in-books.test.mjs (the page's own count + server): the surgery cost of the patient's file and the automatic invoices are one figure, to the toman, where they were
// counted by two rules: 1. the consultant's general discount is larger than the work of the first session, beside healings that are charged in full; 2. the «سایر خدمات» of a
// session on a plan paid 100% cash with 5% off; 3. half of an odd extraction tariff for a re-implanted tooth. The patient's cost itself is not changed by any of them but by the
// rounding of the third. A file with surgery recorded before the discount is counted by plan part (no mark gdp on its session) keeps its invoices and its cost as they were.
// Run: WORKER=<bundle> node file-cost-in-books.test.mjs
import { surgeryPage } from '../../harness/surgery-page.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 900))); if (!c) bad++ };
const w = await surgeryPage(), { h } = w;
const file = (nm, pay, heal, teeth, more) => w.file(nm, d => { d.brand = 'ko'; d.h = Object.assign({}, d.h, { iOnly: 1 }); Object.values(d.s).forEach(x => { x.sel = []; x.isel = []; x.jc = {}; x.cnt = '' }); d.s.imp.sel = teeth;
  d.pay = Object.assign({ opt: '1', cs: '30', cp: '30', n1: '2', n3: '2', exact: 1, unc: '500000' }, pay); if (heal) d.s.imp.ip = Object.assign({}, d.s.imp.ip, { ioh: '1500000', hlc: '1', hlm: 'c' }); if (more) more(d);
  const g = w.run(d => calcPlanTotals(getPlanView(fromDoc('x', d), 1)).gd, d); if (g) Object.assign(d.pay, { gdAmt: String(g.d), gdS: String(g.dS), gdP: String(g.dP) }) });
const invs = id => h.sql(`select day, net, total, gdT, cd from fin_inv where plan='${id}' and st='ok' order by day, no`), net = id => Number(w.net(id));
const owed = id => Number(h.sql(`select coalesce(sum(l.dr-l.cr),0) b from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='inv'`)[0].b) || 0;
const same = (id, t) => { const sg = w.row(id).sg; ok(net(id) === sg.actual - (sg.prs || 0) && owed(id) === net(id), t, { file: sg.actual, prosthesis: sg.prs, invoices: net(id), ledger: owed(id), V: invs(id) }); return sg.actual };
const mark = on => ses => { if (!on) { delete ses.gdp } }; /* a session recorded before the count by plan part */
const CASH = { cs: '100', disc: '5' }, BIG = { gdm: 'a', gdv: '20000000', gdw: 'c', gdwhy: 'آزمون' };
try {
  await h.call('accountant', 'finSync', {});
  { const id = await file('بیمار تخفیف بزرگ', { ...CASH, ...BIG }, true, ['UR6', 'UR5']); let x = await w.record(id, { imp: { UR6: {} } }, false); ok(x.r.ok, 'first session', x.r);
    same(id, 'a discount above the work of the first session: the healing stays charged, in the file and on the invoice');
    await w.toSurgery(id); x = await w.record(id, { imp: { UR5: {} } }, true); ok(x.r.ok, 'second session of the day', x.r); const a = same(id, 'both sessions: one figure, the 5% of the rest of the discount included'); ok(a === w.row(id).total, 'done as planned: the plan\'s total', { a, total: w.row(id).total }) }
  const other = on => ses => { ses.oth = [{ t: 'خدمت آزمون', amt: 350000, u: 1 }]; ses.othx = [{ n: 2 }]; mark(on)(ses) };
  { const id = await file('بیمار سایر خدمات', CASH, false, ['UR6', 'UR5']); const x = await w.record(id, { imp: { UR6: {}, UR5: {} } }, true, { change: other(true) }); ok(x.r.ok, 'surgery with «سایر خدمات» of 700,000', x.r);
    const a = same(id, '«سایر خدمات» on a 100% cash plan: the invoice takes the 5% that the file takes'); ok(a === w.row(id).total + 665000, 'the patient\'s cost: the plan and 700,000 less 5%', { a, total: w.row(id).total });
    const V = invs(id); await h.must('manager', 'm43Apply', { by: 'مدیر' }); ok(JSON.stringify(invs(id)) === JSON.stringify(V), 'the manager\'s rebuild: the same', invs(id)) }
  { const id = await file('بیمار سایر خدمات قبلی', CASH, false, ['UR6', 'UR5']); const x = await w.record(id, { imp: { UR6: {}, UR5: {} } }, true, { change: other(false) }); ok(x.r.ok, 'the same surgery without the mark (recorded before)', x.r);
    const c = JSON.parse(invs(id)[0].cd), n = net(id); await h.must('manager', 'm43Apply', { by: 'مدیر' }); ok(c.b === w.row(id).d.parts.S / 0.95 && net(id) === n, 'its invoice keeps the 5% of the surgery services only', { V: invs(id), n }) }
  for (const now of [true, false]) { const id = await file('بیمار کاشت مجدد ' + (now ? 'تازه' : 'قبلی'), {}, false, ['UR6'], d => { d.s.ext.price = '570507' }); let x = await w.record(id, { imp: { UR6: {} } }, false, { change: mark(now) }); await h.travel(1); await w.toSurgery(id);
    x = await w.record(id, { imp: { UR6: { rs: 'redo' } }, ext: ['UR6'] }, true, { at: new Date(Date.now() + h.off() * 864e5).toISOString(), change: mark(now) }); ok(x.r.ok, 're-implant with its extraction at an odd tariff', x.r); const d = w.row(id).sg.actual - net(id);
    if (now) same(id, 'half of 570,507 is one figure in the file and on the invoice'); else ok(Math.abs(d) === 1, 'recorded before: the file keeps its own rounding, 1 toman from the invoice', { d }) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
