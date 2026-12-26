// type-back-to-complete.ui.test.mjs (browser + server): a plan agreed as «فقط پایه ایمپلنت» with a general discount in toman becomes complete at reception.
// The discount was all on the surgery part; with the prosthesis back it is split by the two parts, and the plan must grow by exactly the price of the
// prosthesis: the typed discount comes off once, never its prosthesis share a second time. The same with the surgery part all in cash (5%): the cash
// discount is then of a larger surgery part, and the plan must be the one the same terms give when it is agreed as complete in the first place.
// Run: WORKER=<bundle> node type-back-to-complete.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok } = w, V = 5100000;
try {
  const p = await w.login('consultant'), s = await w.login('staff');
  /* the consultant's form: Korean brand, the discount, and for the cash plan «نقد کامل» with 5% */
  let n = 0; /* each patient with a national number of his own: reception's sheet asks about a second file of the same person */
  const agree = async (nm, iOnly, cash) => { const id = await w.sent(nm, d => { if (iOnly) d.h.iOnly = 1; d.h.nid = String(4430000001 + n++) }); await w.openForm(p, id); await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'a', V);
    if (cash) { await p.click('[data-pl9pm="cash"]'); await W(200); await p.fill('#p_disc', '5'); await W(300) } await w.agree(p, id); return id };
  for (const cash of [false, true]) { const t = cash ? 'all in cash: ' : '', id = await agree(cash ? 'بیمار فقط پایه نقد' : 'بیمار فقط پایه', true, cash);
    const r0 = w.row(id), p0 = await w.pagePlan(s, id);
    ok(r0.total === p0.total && p0.P === 0 && p0.gd && p0.gd.d === V && p0.gd.dS === V, t + 'agreed without prosthesis: the whole discount is on the surgery part', { total: r0.total, p0 });
    if (cash) ok(p0.total < p0.S && Number(r0.d.pay.cs) === 100, t + 'the plan has its cash discount', { total: p0.total, S: p0.S });
    await s.evaluate(id => openPatientInfoEdit(id), id); await W(1500); await s.evaluate(() => { const c = document.getElementById('rc_ionly'); c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })) }); await W(200); await s.click('#rcSend'); await W(1200);
    if (await s.evaluate(() => { const q = document.getElementById('uxAskSh'); return !!q && !q.hidden })) { await s.click('#uxAskOk'); await W(500) }
    await w.until(() => !w.row(id).d.h.iOnly, 'type recorded'); await W(500); await s.evaluate(() => document.querySelectorAll('.sheet:not([hidden])').forEach(x => { x.hidden = true })); await W(300);
    const r1 = w.row(id), p1 = await w.pagePlan(s, id), pay = r1.d.pay, full = p1.P + p1.gd.dP;
    ok(p1.gd.d === V && p1.gd.dP > 0 && p1.gd.dS + p1.gd.dP === V, t + 'complete: the page splits the same discount by the two parts', p1);
    ok(r1.total === p1.total, t + 'complete: the stored total is the page\'s total', { stored: r1.total, page: p1.total, over: p1.total - r1.total });
    if (!cash) { ok(r1.total - r0.total === full, 'complete: the plan grew by exactly the price of the prosthesis', { grew: r1.total - r0.total, prosthesis: full });
      ok(r1.d.parts && r1.d.parts.S === p1.S && r1.d.parts.P === p1.P, 'complete: the stored parts are the page\'s parts', { parts: r1.d.parts, p1 }) }
    else { const same = w.row(await agree('بیمار کامل نقد', false, true));
      ok(r1.total === same.total, t + 'complete: the total of the same plan agreed as complete on the same terms', { changed: r1.total, agreed: same.total, apart: same.total - r1.total });
      ok(r1.d.parts && same.d.parts && r1.d.parts.S === same.d.parts.S && r1.d.parts.P === same.d.parts.P, t + 'complete: the stored parts of that plan too', { changed: r1.d.parts, agreed: same.d.parts }) }
    ok(Number(pay.gdAmt) === V && Number(pay.gdS) === p1.gd.dS && Number(pay.gdP) === p1.gd.dP, t + 'complete: the stored shares of the discount are the new ones', { gdAmt: pay.gdAmt, gdS: pay.gdS, gdP: pay.gdP }) }
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
