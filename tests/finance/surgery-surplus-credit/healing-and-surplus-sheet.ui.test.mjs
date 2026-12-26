// healing-and-surplus-sheet.ui.test.mjs (browser; owner, 2026-12-26): «تعیین تکلیف مالی» of a file with both a surplus of the surgery money and healing of a surgery not finished yet: healing has its
// own row, the rows add up to the total, the credit (or what is owed) and the prosthesis part stand beside each other, each part asks for its own money. 1366 and 390 px
// Run: WORKER=<bundle> node healing-and-surplus-sheet.ui.test.mjs
import { createRequire } from 'node:module';
import { PW } from '../../harness/audit/A.mjs';
import { openClinic, M, S0, P0 } from './file-steps.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const T = await openClinic(), { h, ok } = T, W = ms => new Promise(r => setTimeout(r, ms)), PE = [], D = 0.05 * S0;
{ const s = JSON.parse((h.sql("select v from kv where k='settings'")[0] || {}).v || '{}'); await h.must('manager', 'settings', { settings: { prices: Object.assign({}, s.prices, { io_heal: { price: String(M) } }) } }); }
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
/* the surgery part paid in full, then the 5% cash discount; a first session (more to come) that did the whole surgery part and closed hl healings */
const file = async (name, hl) => { const id = await T.file(name); await T.pay(id, S0); await h.travel(1); await T.allCash(id); await T.refer(id); await T.save(id, S0 - D, { hl, finish: false }); return id; };
await T.part('sheet', async () => {
  const few = await file('هیلینگ کمتر از اضافه', 1), many = await file('هیلینگ بیشتر از اضافه', 3); await T.same(few, 'one healing: paid by the surplus', { credit: D - M, now: 0, owed: P0 }); await T.same(many, 'three: the surplus and 1.5M more', { credit: 0, now: 3 * M - D, owed: P0 + 3 * M - D });
  for (const w of [1366, 390]) { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
    await p.goto(h.url); await p.click('[data-lrole="staff"]'); await p.fill('#lg_pw', PW.staff); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    for (const [t, id, hl, credit, now] of [['one healing', few, 1, D - M, 0], ['three healings', many, 3, 0, 3 * M - D]]) { const m = w + ' px, ' + t;
      await p.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})); }, id); await W(2500);
      const v = await p.evaluate(() => { const num = t => Number(t.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[^\d−]/g, '').replace('−', '-')), E = [...document.querySelectorAll('#rcmTop .rcmsum>div')]; return { r: E.map(e => [e.querySelector('span').textContent, num(e.querySelector('b').textContent)]), cut: E.filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1).length }; });
      const get = re => (v.r.find(x => re.test(x[0])) || [])[1] || 0, n = v.r.findIndex(x => /پارت جراحی/.test(x[0]) && /قابل پرداخت/.test(x[0])), last = v.r.findIndex((x, i) => i > n && /^(قابل پرداخت|کل هزینه)/.test(x[0]));
      ok(get(/هیلینگ/) === hl * M && v.r.filter(x => /هیلینگ/.test(x[0])).length === 1 && last > 0 && v.r.slice(n < 0 ? 0 : n, last).reduce((a, x) => a + x[1], 0) === v.r[last][1] && v.r[last][1] === S0 - D + P0 + hl * M && !v.cut, m + ': healing in one row, the rows add up to the total', v);
      ok(get(/^بستانکار/) === credit && get(/^مانده/) === P0 + now, m + ': the credit and what is left', v);
      const asked = async k => { await p.click(`[data-pl11pt="${k}"]`); await W(300); return p.evaluate(() => paymentSheet.rcash + (paymentSheet.chq || []).reduce((a, x) => a + x.amount, 0)); };
      { const a = await asked('p'); ok(a === P0, m + ': the prosthesis part in full', a); } if (await p.locator('[data-pl11pt="b"]').isVisible()) { const a = await asked('b'); ok(a === P0 + now, m + ': both parts', a); } if (now && await p.locator('[data-pl11pt="s"]').isVisible()) { const a = await asked('s'); ok(a === now, m + ': the surgery part', a); }
      await p.evaluate(() => { document.getElementById('pcSheet').hidden = true; paymentSheet = null; }); } await c.close(); }
  ok(!PE.length, 'no page errors', PE);
});
await br.close(); await h.stop?.(); console.log(T.bad ? 'FAILED ' + T.bad : 'ALL OK'); process.exit(T.bad ? 1 : 0);
