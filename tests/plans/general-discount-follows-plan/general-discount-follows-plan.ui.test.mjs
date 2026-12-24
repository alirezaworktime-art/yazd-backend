// general-discount-follows-plan.ui.test.mjs (browser + server): the amounts of the consultant's general discount that the plan stores for the invoices
// (pay.gdAmt and its two shares) follow the plan when reception gives it a new total without the consultant's form: the brand chosen later, the plan
// chosen later, the treatment type changed. A percent of a dearer brand is more, of a plan without prosthesis less; the surgery day's invoice then holds
// the discount the patient's file holds. Run: WORKER=<bundle> node general-discount-follows-plan.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { h, ok } = w;
const stored = id => { const p = w.row(id).d.pay; return { d: Number(p.gdAmt), dS: Number(p.gdS), dP: Number(p.gdP) } };
const same = (a, b) => !!a && !!b && a.d === b.d && a.dS === b.dS && a.dP === b.dP;
try {
  const p = await w.login('consultant'), s = await w.login('staff');
  /* 1. ten percent on a complete plan that becomes «فقط پایه ایمپلنت» at reception */
  const b = await w.sent('بیمار نوع درمان'); await w.openForm(p, b); await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'p', 10); await w.agree(p, b);
  const b0 = stored(b); await s.evaluate(id => openPatientInfoEdit(id), b); await W(1500); await s.evaluate(() => { const c = document.getElementById('rc_ionly'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })) }); await W(200); await s.click('#rcSend');
  await w.until(() => w.row(b).d.h.iOnly, 'type recorded'); await W(500);
  const b1 = stored(b), bp = await w.pagePlan(s, b);
  ok(bp.gd && bp.gd.dP === 0 && bp.gd.d < b0.d, 'type change: without prosthesis the ten percent is less', { b0, bp });
  ok(same(b1, bp.gd), 'type change: the stored discount is the one of the plan with the new type', { b1, page: bp.gd });
  ok(w.row(b).total === bp.total, 'type change: the stored total is the page\'s', { total: w.row(b).total, bp });
  await s.evaluate(() => document.querySelectorAll('.sheet:not([hidden])').forEach(x => { x.hidden = true })); await W(300);
  /* 2. two plans, ten percent, the patient picks the larger plan at reception */
  const c = await w.sent('بیمار دو طرح'); await w.openForm(p, c);
  await p.evaluate(() => { planForm.alt.mode = 'full'; planForm.sx = [planCopy(planForm.s)]; planForm.s2 = planForm.sx[0]; ['UR6', 'LR6', 'UL6', 'LL6'].forEach(k => { planForm.sx[0].imp.sel[k] = true }); currentPlanNumber = 1; markPlanChanged(); renderForm() }); await W(400);
  await p.click('#brandTotals [data-brand="ko"]'); await w.discount(p, 'p', 10); await p.click('#confirmBtn'); await W(400); await p.click('#outSheet [data-out="book"]'); await W(600);
  await p.click('#q7Later'); await W(600); try { await p.click('#sgnSkip') } catch (e) { } await w.until(() => w.row(c).status === 'confirmed', 'agreed');
  const c0 = stored(c); await s.evaluate(async id => { const j = await api('get', { id }); alternativePlansPrintSheet(fromDoc(id, j.data || {})) }, c); await W(600); await s.click('#q7PlSh [data-q7pick="2"]'); await w.until(() => !w.row(c).d.pay.plater, 'plan chosen'); await W(500);
  const c1 = stored(c), cp = await w.pagePlan(s, c);
  ok(cp.gd && cp.gd.d > c0.d, 'plan chosen later: the larger plan has a larger ten percent', { c0, cp });
  ok(same(c1, cp.gd), 'plan chosen later: the stored discount is the one of the chosen plan', { c1, page: cp.gd });
  await s.evaluate(() => document.querySelectorAll('.sheet:not([hidden])').forEach(x => { x.hidden = true })); await W(300);
  /* 3. ten percent, the brand left to the patient: the plan stores the discount of the cheapest brand; reception records a dearer one */
  const a = await w.sent('بیمار برند بعد'); await w.openForm(p, a); await w.discount(p, 'p', 10); await w.agree(p, a);
  const a0 = stored(a); await s.evaluate(async id => { const j = await api('get', { id }); openPatientBrandSheet(fromDoc(id, j.data || {})) }, a); await W(500);
  await s.click('[data-pl10br="sw"]'); await w.until(() => w.row(a).d.brand === 'sw', 'brand recorded'); await W(500); await s.evaluate(() => document.querySelectorAll('#pl10BrSh,#pcSheet').forEach(x => { x.hidden = true }));
  const a1 = stored(a), ap = await w.pagePlan(s, a), ar = w.row(a);
  ok(ap.gd && ap.gd.d > a0.d, 'brand later: the dearer brand has a larger ten percent', { a0, ap });
  ok(same(a1, ap.gd), 'brand later: the stored discount is the one of the plan with that brand', { a1, page: ap.gd });
  ok(ar.total === ap.total && ar.total + a1.d === Math.round((ar.total + a1.d) * 0.9) + a1.d, 'brand later: plan total + stored discount = the amount before the discount', { total: ar.total, a1 });
  await w.book(a, 'بیمار برند بعد', ar.total); const ps = await w.login('surgery'); const m = await w.session(ps, a, ['UR6', 'LR6'], true, 'sw'); await W(1500);
  const iv = w.invoices(a), sg = w.row(a).sg;
  ok(!m && iv.length === 1 && sg.diff === 0, 'surgery day: saved as planned, one invoice', { m, n: iv.length, sg: { actual: sg.actual, planned: sg.planned, diff: sg.diff } });
  ok(iv[0] && iv[0].gdT === a1.dS && iv[0].net === iv[0].total - a1.dS, 'surgery day: the invoice holds the surgery share of that discount', { inv: iv[0] && { total: iv[0].total, gdT: iv[0].gdT, net: iv[0].net }, a1 });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
