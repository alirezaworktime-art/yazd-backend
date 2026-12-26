// full-cash-with-general-discount.ui.test.mjs (browser + server): a plan counted to the toman with a general discount and the surgery part 100% cash
// (5% cash discount). The 5% is of the surgery part after its own share of the general discount, in the plan, on the surgery day and in the invoice:
// work done exactly as planned costs the plan total (no difference), and the invoice's «تخفیف نقدی» is the plan's.
// Run: WORKER=<bundle> node full-cash-with-general-discount.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok } = w;
try {
  const p = await w.login('consultant'), nm = 'بیمار نقد و تخفیف';
  const id = await w.sent(nm); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'p', 10);
  await p.click('[data-pl9pm="cash"]'); await W(200); await p.fill('#p_disc', '5'); await W(300); await w.agree(p, id);
  const r = w.row(id), pp = await w.pagePlan(p, id), cash = await p.evaluate(async id => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}); return { on: discOn(r), disc: calcCashAndCheques(r).disc, hl: planHealingInTotal(getPlanView(r, 1)) } }, id);
  ok(r.d.pay.exact && cash.on && cash.disc > 0 && pp.gd.dP > 0 && r.total === pp.total && pp.total === pp.S + pp.P - cash.disc, 'the plan: ten percent off both parts, then 5% of the surgery part', { total: r.total, pp, cash });
  ok(cash.disc === Math.round((pp.S - cash.hl) * 0.05), 'the plan\'s 5% is of the surgery part after its share of the general discount', { cash, S: pp.S });
  await w.book(id, nm, r.total); const ps = await w.login('surgery'), m = await w.session(ps, id, ['UR6', 'LR6'], true, 'ko'); await W(1500);
  const sg = w.row(id).sg, iv = w.invoices(id), cd = iv.reduce((a, v) => a + ((v.cd && Number(v.cd.a)) || 0), 0);
  ok(!m && sg.actual === r.total && sg.diff === 0, 'surgery day as planned: the day costs the plan total, no difference', { m, actual: sg.actual, planned: sg.planned, diff: sg.diff, total: r.total });
  ok(iv.length === 1 && iv[0].gdT === pp.gd.dS, 'the invoice holds the surgery share of the general discount', iv.map(v => ({ total: v.total, gdT: v.gdT, net: v.net, cd: v.cd })));
  ok(cd === cash.disc, 'the invoice\'s «تخفیف نقدی» is the plan\'s 5%', { cd, plan: cash.disc, invoices: iv.map(v => v.cd) });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
