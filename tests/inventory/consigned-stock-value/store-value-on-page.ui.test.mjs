// store-value-on-page.ui.test.mjs (page): the store page counts the stock value as the stock report does.
// «ارزش انبار» and the value on an item's sheet count only the clinic's own units (the supplier's consigned units have no value), and an item used
// beyond its stock counts with the cost of the shortage, so the page total is the total of the stock report.
// The page shows the value the item holds, not a product of rounded figures, so it is the report's figure to the toman; the table of general supplies
// counts the same way.
// Run: node scripts/run-test.mjs tests/inventory/consigned-stock-value/store-value-on-page.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const h = await A.start(); const W = ms => new Promise(r => setTimeout(r, ms)); let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 500))); if (!c) bad++ };
const inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), num = s => { const t = String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)), n = Number(t.replace(/[^0-9]/g, '')); return /[-−]/.test(t) || /^\(.*\)$/.test(t.trim()) ? -n : n };
const sA = (await inv('invSup', { s: { name: 'شرکت الف' } })).id, sB = (await inv('invSup', { s: { name: 'شرکت ب' } })).id;
const recv = async (d, n, price) => { await inv('invRecv', { r: { sup: sA, inv: A.uuid().slice(0, 6), day: h.today(), lines: [{ spec: { kind: 'fix', b: 'IZE', sys: 'S', d, l: '10' }, n, price }] }, sendId: A.uuid() }); return h.sql(`select id from inv_items where b='IZE' and d='${d}'`)[0].id };
const mixed = await recv('4', 2, 10000000); await inv('inv3', { op: 'cin', item: mixed, sup: sB, n: 5, price: 9000000, sendId: A.uuid() });
const total = async () => (await h.must('manager', 'invReport', { kind: 'stock', from: h.today(), to: h.today() })).rows.reduce((a, r) => a + (r.val || 0), 0);
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), PE = [];
try { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
  await p.goto(h.url); await p.click('[data-lrole="inventory"]'); await p.fill('#lg_pw', A.PW.inventory); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
  const kpi = async () => { await p.evaluate(async () => { inventoryState.seg = 'fix'; await pollInv(true); renderInv() }); await W(1000); return num(await p.evaluate(() => { const k = [...document.querySelectorAll('.kpi')].find(x => /ارزش انبار/.test(x.textContent)); return k ? k.querySelector('b').textContent : '' })) };
  const sheet = async id => { await p.evaluate(id => openInvItem(inventoryState.items.find(x => x.id === id)), id); await W(500); const t = await p.evaluate(() => document.getElementById('ivState').textContent); const m = /ارزش\s*([^\s·]+)/.exec(t); return m ? num(m[1]) : null };
  const t1 = await total(), k1 = await kpi(); ok(t1 === 20000000 && k1 === 20000000, '1.1 two own units at 10,000,000 and five consigned: «ارزش انبار» 20,000,000, as the stock report', [t1, k1]);
  const s1 = await sheet(mixed); ok(s1 === 20000000, '1.2 the item sheet: value 20,000,000', s1);
  // an item used beyond its stock
  const short = await recv('5', 1, 8000000); await inv('invMove', { type: 'out', item: short, n: 3, sendId: A.uuid() });
  const t2 = await total(), k2 = await kpi(); ok(t2 === 4000000 && k2 === t2, '2.1 one at 8,000,000 and three issued: the shortage of two counts at its cost, page total = stock report (4,000,000)', [t2, k2]);
  await inv('invRecv', { r: { sup: sA, inv: 'F-9', day: h.today(), lines: [{ item: short, n: 4, price: 8000000 }] }, sendId: A.uuid() });
  const t3 = await total(), k3 = await kpi(); ok(t3 === 36000000 && k3 === t3, '2.2 after the receipt of four: two left at 8,000,000, page total = stock report (36,000,000)', [t3, k3]);
  // an average that is not a whole number: one at 10,000,000 and two at 14,000,000
  const odd = await recv('6', 1, 10000000); await inv('invRecv', { r: { sup: sA, inv: 'F-10', day: h.today(), lines: [{ item: odd, n: 2, price: 14000000 }] }, sendId: A.uuid() });
  const t4 = await total(), k4 = await kpi(), s4 = await sheet(odd); ok(t4 === 74000000 && k4 === t4 && s4 === 38000000, '3.1 three units bought for 38,000,000: the sheet says 38,000,000 and the page total is the stock report to the toman (74,000,000)', [t4, k4, s4]);
  // general supplies: two of our own at 1,000,000 and three consigned
  const gen = (await inv('inv3', { op: 'genNew', name: 'دستکش آزمایشی', unit: 'بسته', sendId: A.uuid() })).id; await inv('invRecv', { r: { sup: sA, inv: 'F-11', day: h.today(), lines: [{ item: gen, n: 2, price: 1000000 }] }, sendId: A.uuid() }); await inv('inv3', { op: 'cin', item: gen, sup: sB, n: 3, price: 900000, sendId: A.uuid() });
  await p.evaluate(async () => { await pollInv(true); inventoryState.seg = 'gen'; renderInv() }); await W(1500);
  const g = await p.evaluate(() => { const t = document.querySelector('[data-ft="i3gT"] table'); if (!t) return null; const H = [...t.querySelectorAll('thead th')].map(x => x.textContent.trim()), i = H.indexOf('ارزش'), r = [...t.querySelectorAll('tbody tr')].find(x => /دستکش آزمایشی/.test(x.textContent)); return r && i >= 0 ? r.children[i].textContent : null });
  ok(g !== null && num(g) === 2000000, '4.1 general supplies: five in the store, three of them consigned: value 2,000,000', g);
} catch (e) { console.log('ERR', e.message.slice(0, 500)); bad++ }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); await b.close(); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
