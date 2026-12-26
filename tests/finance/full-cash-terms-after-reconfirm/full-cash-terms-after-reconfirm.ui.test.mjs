// full-cash-terms-after-reconfirm.ui.test.mjs (browser + server): reception puts an agreed plan on «نقدی کامل»; the consultant's terms are kept so that
// they can come back. When the consultant then agrees the plan again with instalments, the plan is on those new terms: nothing of «نقدی کامل» stays,
// and reception's «طبق طرح مشاور» has nothing to bring back (it must not put the first, replaced terms on the plan).
// Run: WORKER=<bundle> node full-cash-terms-after-reconfirm.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok } = w;
try {
  const p = await w.login('consultant'), s = await w.login('staff'), nm = 'بیمار برگشت به مشاور', T = x => ({ mode: x.mode, cs: x.cs, n1: x.n1, kept: !!x.m50o });
  /* reception's two chips of «تعیین تکلیف مالی», with the page's own amounts */
  const chip = (id, mode) => s.evaluate(async ([id, mode]) => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}); let r2;
    if (mode === 'cash') r2 = copyPlanWithPayment(r, buildFullCashPayment(r)); else { const q = Object.assign({}, r.pay), k0 = r.pay.m50o || {}; CASH_DISCOUNT_PAY_FIELDS.forEach(k => { if (k0[k] !== undefined) q[k] = k0[k]; else delete q[k] }); delete q.m50o; r2 = copyPlanWithPayment(r, q) }
    const n = calcPlanPartTotals(r2); try { return await api('m50PayMode', { id, mode, total: n.total, parts: { S: n.S, P: n.P }, by: 'پذیرش' }) } catch (e) { return { ok: false, error: e.message } } }, [id, mode]);
  const id = await w.sent(nm); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await p.click('[data-pl9pm="inst"]'); await p.click('#payOpt [data-opt="1"]'); await w.type(p, 'p_cs', 30); await w.type(p, 'p_n1', 3); await W(200); await w.agree(p, id);
  const r0 = w.row(id); ok(r0.d.pay.cs === '30' && !r0.d.pay.m50o, 'agreed with 30% cash and three cheques', T(r0.d.pay));
  const c = await chip(id, 'cash'), r1 = w.row(id);
  ok(c && c.ok && r1.d.pay.m50o && r1.d.pay.mode === 'cash' && r1.total < r0.total, 'reception: «نقدی کامل» with the 5%, the consultant\'s terms kept', { c, total: r1.total, pay: T(r1.d.pay) });
  await w.openForm(p, id); await p.click('[data-pl9pm="inst"]'); await p.click('#payOpt [data-opt="1"]'); await w.type(p, 'p_cs', 50); await w.type(p, 'p_n1', 2); await W(200); await w.agreeAgain(p, id);
  const r2 = w.row(id);
  ok(r2.d.pay.mode === 'inst' && r2.d.pay.cs === '50' && r2.total === r0.total, 'the consultant agrees again: 50% cash and two cheques, the full amount', { total: r2.total, pay: T(r2.d.pay) });
  ok(!r2.d.pay.m50o, 'nothing of «نقدی کامل» is kept on the plan', r2.d.pay.m50o);
  const b = await chip(id, 'plan'), r3 = w.row(id);
  ok(b && b.ok && b.same === 1, '«طبق طرح مشاور» has nothing to bring back', b);
  ok(r3.d.pay.cs === '50' && r3.d.pay.n1 === '2' && r3.total === r2.total, 'the plan stays on the consultant\'s new terms', { total: r3.total, pay: T(r3.d.pay) });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
