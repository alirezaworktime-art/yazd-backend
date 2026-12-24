// payment-above-cost.ui.test.mjs (browser; owner, 2026-12-24): «تعیین تکلیف مالی» with both parts chosen and more cash than the cost: the cost does not grow, the surplus is the
// patient's credit (file, balance, debt report, cash box) and the page says so while the amount is typed; the payment form of the file (accountant) says it too. 1366 and 390 px.
// Run: WORKER=<bundle> node payment-above-cost.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const PE = [], M = 1e6;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const br = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), OLD = A.REC.queueAdd[0].req.id;
const login = async (role, w) => { const c = await br.newContext({ viewport: { width: w, height: 850 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(role + ': ' + e.message.slice(0, 200))); p.on('dialog', x => x.accept().catch(() => { }));
  await p.goto(h.url); await p.click(`[data-lrole="${role}"]`); await p.fill('#lg_pw', A.PW[role]); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove())); return p };
/* every visible field and note stays inside the window and the sheet */
const inside = (p, sel) => p.evaluate(sel => { const b = document.querySelector(sel); return !!b && [b, ...b.querySelectorAll('*')].every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= -1 && r.right <= innerWidth + 1) }) && document.documentElement.scrollWidth <= innerWidth + 1 }, sel);
const shot = (p, s, n) => process.env.OUT ? p.locator(s).first().screenshot({ path: process.env.OUT + '/' + n + '.png' }) : null;
const bal = async id => (await h.must('staff', 'get', { id })).bal, fa = n => Number(n).toLocaleString('fa-IR');
try {
  for (const w of [1366, 390]) { const name = 'بیمار اضافه ' + w, id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const b0 = await bal(id), T = b0.total, box = async () => Number((await h.must('accountant', 'cashDay', { day: h.today() })).expected) || 0, box0 = await box();
    const p = await login('staff', w); await p.evaluate(async id => { const j = await api('get', { id }); openPostConfirm(fromDoc(id, j.data || {})) }, id); await W(1800);
    await p.click('[data-pl11pt="b"]'); await W(400); while (await p.locator('#pcSheet [data-m12x]').count()) { await p.locator('#pcSheet [data-m12x]').first().click(); await W(100) }
    const over = () => p.evaluate(() => (document.getElementById('pcOver') || {}).textContent || '');
    await p.fill('#pc_cash', String(T)); await W(250); let s = await over(); ok(!s, w + ' exactly the cost: no notice', s);
    await p.fill('#pc_cash', String(T + 10 * M)); await W(250); s = await over(); ok(s.includes(fa(10 * M)) && /هزینه عوض نمی‌شود؛ این مبلغ بستانکاری بیمار می‌شود/.test(s), w + ' 10M more: the page says it becomes credit', s);
    await p.locator('#pcOver').scrollIntoViewIfNeeded().catch(() => { }); await shot(p, '#pcSheet', 'over-' + w); ok(await inside(p, '#pcSheet'), w + ' the sheet fits');
    await p.click('[data-pcpos="cash"]'); await p.click('#pcSave'); await W(500); s = await p.evaluate(() => (document.getElementById('pcMsg') || {}).textContent || ''); ok(s.includes(fa(10 * M)) && /بستانکاری بیمار است/.test(s), w + ' and after the save', s); await W(2000);
    const b = await bal(id), pays = h.sql(`select sum(amount) a from pays where plan='${id}' and st<>'del'`)[0].a; ok(pays === T + 10 * M && b.total === T && b.credit === 10 * M && Math.max(0, b.rest) === 0, w + ' the cost is the same, the surplus is credit', [T, pays, b]);
    const box1 = await box(); ok(box1 - box0 === T + 10 * M, w + ' the cash box holds the whole amount received', [box0, box1]);
    const R = await h.must('manager', 'accReport', { from: h.today(), to: h.today() }), c = (R.cred || []).find(x => x.id === id || x.name === name); ok(c && c.credit === 10 * M && !(R.debt || []).some(x => x.name === name), w + ' the debt report lists the credit', [c]);
    await p.context().close();
    const q = await login('accountant', w); await q.evaluate(id => openFile(id, '', 'pay'), id); await W(2500); if (await q.locator('[data-ux6pay="open"]').count()) await q.click('[data-ux6pay="open"]'); await W(500);
    if (await q.locator('#py_amount').count()) { await q.fill('#py_amount', '2000000'); await W(300); s = await q.evaluate(() => (document.getElementById('pyOver') || {}).textContent || ''); ok(s.includes(fa(2 * M)), w + ' the payment form of the accountant says it too', s); await shot(q, '.ux6pbox', 'pyover-' + w); ok(await inside(q, '#pyOver'), w + ' it fits') } else ok(0, w + ' the payment form was not found');
    await q.context().close(); }
  ok(!PE.length, 'no page errors', PE);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
await br.close(); await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
