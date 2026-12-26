// invoice-discount-by-part.ui.test.mjs (browser + server): the consultant's general discount on the automatic invoices. The patient's file takes the
// surgery share of it on the surgery work and the prosthesis share on the crowns; the invoices must hold the same: the surgery day's invoice the surgery
// share (never the discount of the crowns too), a prosthesis day's invoice the percent of its crown work that the plan gives the crowns, and never more than the whole discount.
// Run: WORKER=<bundle> node invoice-discount-by-part.ui.test.mjs
import { planDay, W, A } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { h, ok } = w, sum = (L, c) => L.reduce((a, l) => a + (l.cat === c ? Number(l.amt) || 0 : 0), 0);
try {
  const p = await w.login('consultant'), nm = 'بیمار تخفیف دو پارت';
  const id = await w.sent(nm); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'p', 10); await w.agree(p, id);
  const pp = await w.pagePlan(p, id), r = w.row(id), g = pp.gd;
  ok(g && g.dS > 0 && g.dP > 0 && Number(r.d.pay.gdS) === g.dS && Number(r.d.pay.gdP) === g.dP, 'the plan stores the two shares of its ten percent', { g, pay: r.d.pay });
  await w.book(id, nm, r.total); const ps = await w.login('surgery'), m = await w.session(ps, id, ['UR6', 'LR6'], true, 'ko'); await W(1500);
  const sg = w.row(id).sg, i1 = w.invoices(id);
  ok(!m && sg.diff === 0 && i1.length === 1 && sum(i1[0].lines, 'p') === 0, 'surgery day as planned: no difference, one invoice of surgery services', { m, diff: sg.diff, n: i1.length });
  ok(i1[0] && i1[0].gdT === g.dS, 'surgery day: the invoice holds the surgery share of the discount, not the crowns\' share too', { gdT: i1[0] && i1[0].gdT, g });
  ok(i1[0] && i1[0].net === pp.S, 'surgery day: the invoice net is the surgery part of the plan', { net: i1[0] && i1[0].net, S: pp.S });
  /* a prosthesis day: the impression of both units, priced */
  h.sql(`update fin_svc set price=1500000 where name='قالبگیری پایه'`);
  await h.call('staff', 'discharge', { id, by: 'منشی' }); await h.must('surgery', 'prosMap', { id, map: { LR6: 'a', UR6: 'a' }, note: '', by: 'پزشک' });
  await h.travel(1); const d2 = h.today(); await h.appt(id, nm, 'impr', d2, '', '11:20'); const aid = h.appts(id).slice(-1)[0].id;
  await h.must('surgery', 'prosSess', { id, aid, work: 'impr', result: '', note: '', by: 'پزشک', ty: 'impr', pt: { LR6: 'a', UR6: 'a' }, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, sendId: A.uuid() }); await W(800);
  const all = w.invoices(id), i2 = all.find(v => v.day === d2), lp = i2 ? sum(i2.lines, 'p') : 0;
  ok(i2 && lp > 0, 'prosthesis day: an invoice with priced prosthesis services', { i2: i2 && { total: i2.total, gdT: i2.gdT }, lp });
  const share = Math.min(g.dP, Math.round(g.dP * lp / (Number(r.d.parts.P) + g.dP)));
  ok(i2 && share > 0 && i2.gdT === share, 'prosthesis day: the invoice holds the part of the prosthesis share that goes with its crown work', { gdT: i2 && i2.gdT, lp, dP: g.dP, share });
  ok(all.reduce((a, v) => a + (v.gdT || 0), 0) <= g.d && all.find(v => v.day !== d2).gdT === g.dS, 'the invoices together never hold more than the discount; the surgery day\'s invoice is as it was', all.map(v => [v.day, v.gdT]));
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
