// surgery-surplus-credit.ui.test.mjs (browser; owner, 2026-12-26): the surgery money is paid in full and the cost falls (5% cash discount, or less work): the header, «تعیین تکلیف مالی», the payments
// tab, the refund form, the creditors list and the patient's own page show the credit and, beside it, the prosthesis part in full. 1366 and 390 px
// Run: WORKER=<bundle> node surgery-surplus-credit.ui.test.mjs
import { createRequire } from 'node:module';
import { PW } from '../../harness/audit/A.mjs';
import { openClinic, M, S0, P0 } from './file-steps.mjs';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const T = await openClinic(), { h, ok } = T, W = ms => new Promise(r => setTimeout(r, ms)), PE = [], fa = n => Number(n).toLocaleString('fa-IR');
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = async w => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { })); return p; };
const login = async (role, w) => { const p = await page(w); await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p; };
/* nothing leaves the window, no text is cut */
const inside = (p, sel) => p.evaluate(sel => { const b = document.querySelector(sel); return !!b && [b, ...b.querySelectorAll('*')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1 && (getComputedStyle(e).overflowX !== 'hidden' || e.scrollWidth <= e.clientWidth + 1)); }) && document.documentElement.scrollWidth <= innerWidth + 1; }, sel);
const shot = (p, s, n) => process.env.OUT ? p.locator(s).first().screenshot({ path: process.env.OUT + '/' + n + '.png' }) : null;
const text = (p, sel) => p.evaluate(sel => ((document.querySelector(sel) || {}).textContent || '').replace(/\s+/g, ' '), sel);
await T.part('pages', async () => {
  for (const w of [1366, 390]) {
    const name = 'اضافه‌ی جراحی ' + w, id = await T.file(name), D = 0.05 * S0; await T.pay(id, S0); await T.refer(id); await T.save(id, S0); await T.discount(id);
    ok(await T.same(id, w + ' the discount after the surgery', { credit: D, owed: P0 }), w + ' the server');
    const p = await login('staff', w); await p.evaluate(id => openFile(id, '', 'pay'), id); await W(2500);
    let s = await text(p, '#pfSheet .oweb'); ok(s.includes('بستانکار') && s.includes(fa(D)) && !s.includes('بدهکار'), w + ' header: the credit', s);
    s = await text(p, '#pfSheet .owefull'); ok(s.includes(fa(P0)) && s.includes('بدهی امروز نیست'), w + ' header: the prosthesis part later, in full', s);
    s = await text(p, '#pfSheet .paysum'); ok(s.includes(fa(P0)), w + ' payments tab: what is left', s); s = await p.evaluate(() => [...document.querySelectorAll('#pfSheet .banner.info')].map(x => x.textContent).join(' ')); ok(s.includes(fa(D)) && s.includes('بستانکار'), w + ' payments tab: the credit', s);
    ok(await inside(p, '#pfSheet .oweb') && await inside(p, '#pfSheet .owefull') && await inside(p, '#pfSheet .paysum') && await inside(p, '#pfSheet .banner.info'), w + ' the file fits'); await shot(p, '#pfSheet .paysum', 'credit-pays-' + w); await shot(p, '#pfSheet', 'credit-file-' + w);
    await p.evaluate(async id => { document.getElementById('pfSheet').hidden = true; const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})); }, id); await W(2500);
    const cells = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#rcmTop .rcmsum>div')].map(x => [x.querySelector('span').textContent, x.querySelector('b').textContent]))); ok(cells['بستانکار'] === fa(D) && cells['مانده'] === fa(P0), w + ' the sheet: credit and what is left', cells);
    const asked = () => p.evaluate(() => paymentSheet.rcash + (paymentSheet.chq || []).reduce((a, x) => a + x.amount, 0)); await p.click('[data-pl11pt="p"]'); await W(300); ok(await asked() === P0, w + ' the prosthesis part is asked for in full', await asked()); if (await p.locator('[data-pl11pt="b"]').isVisible()) { await p.click('[data-pl11pt="b"]'); await W(300); ok(await asked() === P0, w + ' both parts: the same', await asked()); }
    ok(await inside(p, '#pcSheet'), w + ' the sheet fits'); await shot(p, '#rcmTop', 'credit-sheet-' + w); await p.context().close();
    const a = await login('accountant', w); await a.evaluate(() => { showView('acc'); }); await W(1500); await a.evaluate(() => loadAccRep()); await W(1500); const b = a.locator(`[data-fx4rf="${id}"]`); ok(await b.count() === 1 && await b.getAttribute('data-fx4max') === String(D), w + ' the creditors list gives the credit back');
    if (await b.count()) { await b.click(); await W(300); ok((await text(a, '#fx4RfSheet')).includes(fa(D)) && await inside(a, '#fx4RfSheet'), w + ' the refund form'); await a.fill('#fx4_rfn', 'اضافه‌ی پول جراحی'); await a.click('#fx4RfGo'); await W(1500); }
    ok(await T.same(id, w + ' the refund is entered', { credit: 0, rfHeld: D, owed: P0 }), w + ' the server, refund open'); await a.context().close();
    const q = await login('staff', w); await q.evaluate(id => openFile(id, '', 'pay'), id); await W(2500); s = await text(q, '#pfSheet .oweb'); ok(s.includes(fa(D)) && s.includes('استرداد باز'), w + ' header: still his money until it is paid', s); ok((await text(q, '#pfSheet .owefull')).includes(fa(P0)), w + ' and the prosthesis part'); ok(await inside(q, '#pfSheet .oweb') && await inside(q, '#pfSheet .owefull') && await inside(q, '#pfSheet .paysum') && await inside(q, '#pfSheet .banner.info'), w + ' the file still fits'); await shot(q, '#pfSheet', 'credit-refund-' + w);
    await q.evaluate(async id => { document.getElementById('pfSheet').hidden = true; const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})); }, id); await W(2500); s = await text(q, '#rcmTop .rcmsum'); ok(s.includes('استرداد باز' + fa(D)) && s.includes('مانده' + fa(P0)) && !s.includes('بستانکار'), w + ' the sheet: the open refund and what is left', s); ok(await inside(q, '#rcmTop'), w + ' it fits'); await shot(q, '#rcmTop', 'refund-sheet-' + w);
    { const { tok } = await h.must('consultant', 'patLink', { id, snap: {} }); await q.goto(h.url.replace(/\/$/, '') + '/p#' + tok); await W(2000); s = await text(q, 'body'); ok(s.includes(fa(D)) && s.includes(fa(P0)), w + ' the page of the patient', s.slice(0, 600)); ok(await inside(q, 'body'), w + ' it fits'); } await q.context().close();
  }
  ok(!PE.length, 'no page errors', PE);
});
await br.close(); await h.stop?.(); console.log(T.bad ? 'FAILED ' + T.bad : 'ALL OK'); process.exit(T.bad ? 1 : 0);
