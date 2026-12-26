// brand-columns-own-split.ui.test.mjs (browser + server): a plan with a general discount in toman whose brand the patient chooses later. The discount is
// split between the two parts by the parts of the plan's brand, so every brand has its own split. What the patient takes home (the plan sheet), the
// consultant's brand tiles and reception's brand sheet must show each brand with the amounts the plan is recorded with once that brand is chosen:
// the two parts on instalments, and the total too when the surgery part is paid in cash with the 5%.
// Run: WORKER=<bundle> node brand-columns-own-split.ui.test.mjs
import { planDay, W } from '../../harness/browser/plan-day.mjs';
const w = await planDay(), { ok } = w, K = 'sw';
try {
  const p = await w.login('consultant'), s = await w.login('staff');
  /* the brand's row of the plan sheet, as drawn: [surgery part, its cash] and [prosthesis part, its cash], and what the plan would be recorded with */
  const paper = (pg, id) => pg.evaluate(async ([id, K]) => { const j = await api('get', { id }), r = fromDoc(id, j.data || {}), out = [], t0 = window.drawPdfText, b0 = window.drawPdfBox, num = t => Number(toEnglishDigits(String(t)).replace(/[^\d]/g, ''));
    window.drawPdfText = (cx, t) => { out.push(String(t)) }; window.drawPdfBox = () => { };
    try { totalsBlock(r).draw({ fillRect() { }, fillStyle: '' }, 0) } finally { window.drawPdfText = t0; window.drawPdfBox = b0 }
    const nm = BRANDS.find(b => b.k === K).n, at = out.map((t, i) => t === nm ? i : -1).filter(i => i >= 0), r2 = Object.assign({}, r, { brand: K }), T = calcPlanTotals(getPlanView(r2, 1));
    return { rows: at.map(i => [num(out[i + 1]), num(out[i + 2])]), S: T.surg[K], P: T.pros, total: planTotal(r2), titles: out.filter(t => /^ب\) پروتز/.test(t)) } }, [id, K]);
  const tile = async (pg, q) => { const t = await pg.evaluate(q => { const b = document.querySelector(q); return b ? [b.querySelector('b').textContent, b.querySelectorAll('small')[1].textContent].map(x => Number(toEnglishDigits(x).replace(/[^\d]/g, ''))) : null }, q); return t && { sum: t[0], cash: t[1] } };
  const choose = async id => { await s.evaluate(async id => { const j = await api('get', { id }); openPatientBrandSheet(fromDoc(id, j.data || {})) }, id); await W(600); const t = await tile(s, `#pl10BrSh [data-pl10br="${K}"]`);
    await s.click(`[data-pl10br="${K}"]`); await w.until(() => w.row(id).d.brand === K, 'brand recorded'); await W(500); await s.evaluate(() => document.querySelectorAll('#pl10BrSh,#pcSheet').forEach(x => { x.hidden = true })); return t };
  /* 1. instalments: the two parts */
  const a = await w.sent('بیمار برند بعد اقساط'); await w.openForm(p, a); await w.discount(p, 'a', 5100000); await p.click('[data-pl9pm="inst"]'); await W(300); await w.agree(p, a);
  const a0 = await paper(p, a); ok(w.row(a).d.brand === 'ref' && w.row(a).d.pay.blater, 'agreed with the brand left to the patient', { brand: w.row(a).d.brand });
  ok(a0.rows.length === 2 && a0.rows[0][0] === a0.S && a0.rows[1][0] === a0.P, 'plan sheet: the brand\'s surgery and prosthesis parts are its own', a0);
  ok(a0.titles.length === 1 && /به تفکیک برند/.test(a0.titles[0]), 'plan sheet: the prosthesis part is printed per brand', a0.titles);
  await choose(a); const ra = w.row(a);
  ok(ra.total === a0.S + a0.P && ra.d.parts.S === a0.S && ra.d.parts.P === a0.P, 'recorded after the choice: the parts of the paper', { total: ra.total, parts: ra.d.parts, paper: a0.rows });
  /* 2. the surgery part in cash with the 5%: the total */
  const b = await w.sent('بیمار برند بعد نقد'); await w.openForm(p, b); await w.discount(p, 'a', 5100000); await p.click('[data-pl9pm="cash"]'); await W(200); await w.type(p, 'p_disc', 5); await W(400);
  const tc = await tile(p, `#brandTotals [data-brand="${K}"]`); await w.agree(p, b);
  const b0 = await paper(p, b), tr = await choose(b), rb = w.row(b);
  ok(b0.rows.length === 2 && b0.rows[0][0] === b0.S && b0.rows[1][0] === b0.P, 'cash plan sheet: the brand\'s parts are its own', b0);
  ok(b0.rows[0][1] + b0.rows[1][1] === b0.total, 'cash plan sheet: the cash of the two parts is the brand\'s total', b0);
  ok(tc && tc.cash === b0.total, 'consultant\'s tile: the cash amount of the brand is its total', { tc, total: b0.total });
  ok(tr && tr.sum === b0.total && tr.cash === b0.total, 'reception\'s brand sheet: one amount on the brand\'s tile', { tr, total: b0.total });
  ok(rb.total === b0.total, 'recorded after the choice: the total of the paper', { total: rb.total, paper: b0.total });
  ok(!w.PE.length, 'no page error', w.PE);
} catch (e) { ok(false, 'ERR ' + String(e && e.stack || e).slice(0, 600)) }
await w.stop(); console.log(w.bad() ? 'FAILED ' + w.bad() : 'ALL OK'); process.exit(w.bad() ? 1 : 0);
