// store-page-writes.ui.test.mjs: storekeeper page — a double tap on «ثبت ورود امانی» / «ثبت امانت» records once, a price left empty (or 0) enters at the average.
// Run: node scripts/run-test.mjs tests/inventory/consignment-loans-prices/store-page-writes.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
await h.must('inventory', 'invSup', { s: { name: 'تأمین‌کننده الف' } });
const fix = (await h.must('inventory', 'invMove', { type: 'in', spec: { kind: 'fix', b: 'IZA', sys: 'S', d: '4', l: '10' }, n: 5, price: 100, sendId: A.uuid() })).id;
const gen = (await h.must('inventory', 'inv3', { op: 'genNew', name: 'دستکش' })).id; await h.must('inventory', 'invMove', { type: 'in', item: gen, n: 10, price: 200, sendId: A.uuid() });
const item = id => h.sql(`select qty, coalesce(cq,0) cq, avg, val from inv_items where id='${id}'`)[0];
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), PE = [];
try { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="inventory"]'); await p.fill('#lg_pw', A.PW.inventory); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const seg = async s => { await p.evaluate(async s => { inventoryState.seg = s; await pollInv(true); renderInv() }, s); await W(1200) };
  const twice = id => p.evaluate(id => { const t = document.getElementById(id); t.click(); t.click() }, id);
  await seg('cons'); await p.evaluate(() => document.getElementById('i3CinBtn').click()); await p.evaluate(id => { document.getElementById('i3c_item').value = id; document.getElementById('i3c_n').value = '3' }, fix); await twice('i3CinOk'); await W(1800);
  ok(item(fix).qty === 8 && item(fix).cq === 3, 'consigned receipt, double tap: 3 units once', item(fix));
  await seg('cons'); await p.evaluate(() => document.getElementById('i3LoanBtn').click()); await p.evaluate(id => { document.getElementById('i3l_item').value = id; document.getElementById('i3l_who').value = 'کلینیک' }, fix); await twice('i3LoanOk'); await W(1800);
  ok(item(fix).qty === 7 && h.sql('select count(*) n from inv_loan')[0].n === 1, 'loan, double tap: one loan of one unit', item(fix));
  const recv = async (n, price) => { await seg('gen'); await p.click(`[data-i3gmv="in"][data-id="${gen}"]`); await W(300); const v = await p.inputValue('#uxAskSh [data-ak="1"]'); await p.fill('#uxAskSh [data-ak="0"]', n); if (price !== null) await p.fill('#uxAskSh [data-ak="1"]', price); await p.click('#uxAskOk'); await W(1500); return v };
  const v = await recv('10', null); ok(v === '' && item(gen).avg === 200 && item(gen).val === 4000, 'general item, price left as it is: the average stays 200', [v, item(gen)]);
  await recv('5', '0'); ok(item(gen).avg === 200 && item(gen).val === 5000, 'price 0: the same', item(gen)); await recv('5', '۴۰۰'); ok(item(gen).qty === 30 && item(gen).val === 7000, 'a typed price counts', item(gen));
} catch (e) { console.log('ERR', e.message.slice(0, 500)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
