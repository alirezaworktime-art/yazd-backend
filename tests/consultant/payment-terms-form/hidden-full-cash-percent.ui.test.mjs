// hidden-full-cash-percent.ui.test.mjs (browser + server): the 5% cash discount is for a surgery part paid 100% in cash. «۷۰٪ نقد، بقیه روز قالب‌گیری»
// has its own percent and hides the two percent boxes: a 100% typed there before must not stay behind unseen and give the 5% to a plan paid 70% in cash.
// And «نقد کامل» chosen after that option is all in cash, not that option any more. Run: WORKER=<bundle> node hidden-full-cash-percent.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok } = w;
try {
  const p = await w.login('consultant'), form = () => p.evaluate(() => ({ cs: String(planForm.pay.cs || ''), cp: String(planForm.pay.cp || ''), opt: String(planForm.pay.opt || ''), mode: getPaymentMode(), on: discOn(planForm), total: planTotal(planForm), box: !!(document.getElementById('p_cs') && document.getElementById('p_cs').offsetParent) }));
  /* 1. instalments, 100% of the surgery part typed, then the 70% option */
  const a = await w.sent('بیمار هفتاد درصد'); await w.openForm(p, a); await p.click('#brandTotals [data-brand="ko"]'); await p.click('[data-pl9pm="cash"]'); await W(200); await w.type(p, 'p_disc', 5); await p.click('[data-pl9pm="inst"]'); await W(200);
  await w.type(p, 'p_cs', 100); await W(200); const f0 = await form();
  ok(f0.cs === '100' && f0.on && f0.box, 'instalments with 100% of the surgery part in cash: the 5% is on, the box is seen', f0);
  await p.click('#payOpt [data-opt="3"]'); await W(300); const f1 = await form();
  ok(f1.opt === '3' && !f1.box, 'the 70% option is chosen and the percent box is hidden', f1);
  ok(f1.cs === '' && !f1.on && f1.total > f0.total, 'the hidden 100% is gone: no 5%, the plan costs its full amount', { f0, f1 });
  await w.agree(p, a); const ra = w.row(a), pa = await w.pagePlan(p, a);
  ok(String(ra.d.pay.opt) === '3' && !(Number(ra.d.pay.cs) >= 100) && ra.total === pa.S + pa.P, 'agreed: the stored total is the two parts, without a cash discount', { total: ra.total, pa, pay: { cs: ra.d.pay.cs, opt: ra.d.pay.opt } });
  /* 2. the 70% option first, then «نقد کامل» */
  const b = await w.sent('بیمار نقد کامل'); await w.openForm(p, b); await p.click('#brandTotals [data-brand="ko"]'); await p.click('[data-pl9pm="inst"]'); await W(200); await p.click('#payOpt [data-opt="3"]'); await W(200);
  await p.click('[data-pl9pm="cash"]'); await W(200); await w.type(p, 'p_disc', 5); await W(200); const f2 = await form();
  ok(f2.mode === 'cash' && f2.on && f2.opt !== '3', '«نقد کامل» after the 70% option: all in cash with the 5%, no longer that option', f2);
  await w.agree(p, b); const rb = w.row(b);
  ok(String(rb.d.pay.opt) !== '3' && String(rb.d.pay.cs) === '100' && rb.total === f2.total, 'agreed: stored as all in cash', { total: rb.total, pay: { cs: rb.d.pay.cs, opt: rb.d.pay.opt, mode: rb.d.pay.mode } });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
