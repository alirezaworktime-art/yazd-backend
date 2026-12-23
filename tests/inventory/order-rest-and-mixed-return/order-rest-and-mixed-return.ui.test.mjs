// order-rest-and-mixed-return.ui.test.mjs (server, then the storekeeper page): an order stored as fully received whose lines still wait for goods (an
// older version closed it too early) takes its rest, a complete or cancelled one does not; a return without a supplier on an item that holds our own
// and consigned units asks for the supplier, so the debt to him is never lost.
// Run: node scripts/run-test.mjs tests/inventory/order-rest-and-mixed-return/order-rest-and-mixed-return.ui.test.mjs
import { createRequire } from 'node:module';
const req = createRequire(process.env.NODE_TOOLS || new URL('../../../package.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')); const { chromium } = req('playwright-core');
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid } = A; const h = await A.start(), W = ms => new Promise(r => setTimeout(r, ms)), PE = [];
let bad = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 600))); if (!c) bad++ };
const inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), call = (a, b) => h.call('inventory', a, { by: 'انبار', ...b }), set = q => { try { h.sql(q) } catch (e) { if (!/no.*(row|result|column)|not return/i.test(String(e))) throw e } };
const item = id => h.sql(`select qty, coalesce(cq,0) cq, coalesce(val,0) val from inv_items where id='${id}'`)[0], st = id => h.sql(`select st from inv_po where id='${id}'`)[0].st;
const fresh = async (d, n = 1) => (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZA', sys: 'S', d, l: '10' }, n, price: 100, sendId: uuid() })).id;
const recv = (po, it, n) => call('invRecv', { r: { po, day: h.today(), lines: [{ item: it, n, price: 100 }] }, sendId: uuid() });
const listed = async id => (await inv('invPo', { op: 'list' })).items.find(p => p.id === id) || {};
const con = async id => (await inv('inv3', { op: 'consign' })).rows.find(r => r.item === id) || { used: 0, owed: 0 };
try {
  const sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id, sup2 = (await inv('invSup', { s: { name: 'تأمین‌کننده ب' } })).id;
  const order = async (it, day) => (await inv('invPo', { op: 'new', po: { sup, day, lines: [{ item: it, n: 5, price: 100 }, { item: it, n: 5, price: 100 }] } })).id;
  /* ---- orders */
  const a = await fresh('3.5'), P1 = await order(a); ok((await recv(P1, a, 5)).ok && st(P1) === 'partial', 'setup: 5 of 10 received'); set(`update inv_po set st='received' where id='${P1}'`); /* as the older version left it */
  ok((await listed(P1)).st === 'partial' && (await inv('invPo', { op: 'get', id: P1 })).po.st === 'partial', 'the list and the order say: partly received', await listed(P1));
  { const r = await h.must('manager', 'invReport', { kind: 'po', from: h.today(), to: h.today() }), x = r.rows.find(x => x.id === P1); ok(x.left === 5 && x.st === 'partial', 'the report of the orders too', x); }
  let r = await recv(P1, a, 5); ok(r.ok && item(a).qty === 11 && st(P1) === 'received', 'the second delivery is accepted and completes it', [r, item(a), st(P1)]);
  r = await recv(P1, a, 1); ok(!r.ok && /کامل دریافت/.test(r.error) && item(a).qty === 11, 'a complete order stays closed', r); r = await call('invPo', { op: 'cancel', id: P1, note: 'x' }); ok(!r.ok && st(P1) === 'received' && (await listed(P1)).st === 'received', 'and is not cancelled', r);
  const P2 = await order(a); await recv(P2, a, 5); await inv('invPo', { op: 'cancel', id: P2, note: 'نیامد' }); r = await recv(P2, a, 5); ok(!r.ok && /لغو/.test(r.error) && (await listed(P2)).st === 'cancel', 'a cancelled order stays closed', r);
  const P3 = await order(a); await recv(P3, a, 5); set(`update inv_po set st='received', day='2020-01-01' where id='${P3}'`); ok((await listed(P3)).st === 'partial', 'an old one with a rest is in the list'); r = await call('invPo', { op: 'cancel', id: P3, note: 'نیامد' }); ok(r.ok && st(P3) === 'cancel', 'and its rest can be cancelled', r);
  { /* the item is merged into the surgery list: the rest of such an order goes along */
    await h.must('manager', 'settings', { settings: { catalog: [{ b: 'JD', sys: '', g: 'ko', d: ['4'], l: ['10'], h: [] }] } }); const o = await fresh('3.8'), P5 = await order(o); await recv(P5, o, 5); set(`update inv_po set st='received' where id='${P5}'`);
    const t = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'JD', sys: '', d: '4', l: '10' }, n: 1, price: 100, sendId: uuid() })).id; await inv('invCat', { op: 'map', item: o, b: 'JD', sys: '', d: '4', l: '10' });
    const w = st(P5); r = await recv(P5, t, 5); ok(w === 'partial' && r.ok && st(P5) === 'received' && item(t).qty === 12, 'after a merge its rest is received on the listed item', [w, r, item(t), st(P5)]); }
  /* ---- returns */
  const cin = (id, n) => inv('inv3', { op: 'cin', item: id, sup, n, price: 1000, sendId: uuid() }), ret = (id, n, s) => call('invMove', { type: 'ret', item: id, n, ...(s ? { sup: s } : {}), sendId: uuid() });
  const m = await fresh('4', 5); await cin(m, 3); const m0 = JSON.stringify(item(m)); r = await ret(m, 2); ok(!r.ok && /تأمین‌کننده را انتخاب/.test(r.error) && JSON.stringify(item(m)) === m0, 'own and consigned units, no supplier: refused, nothing moved', [r, item(m)]);
  r = await ret(m, 2, sup2); ok(r.ok && item(m).qty === 6 && item(m).cq === 3, 'with the supplier of our own units: ours go back', item(m)); r = await ret(m, 1, sup); ok(r.ok && item(m).cq === 2 && (await con(m)).owed === 0, 'with the consigning supplier: his go back', item(m));
  const own = await fresh('4.5', 4); r = await ret(own, 1); ok(r.ok && item(own).qty === 3, 'only our own: as before', r);
  const cs = await fresh('5', 1); await inv('invMove', { type: 'out', item: cs, n: 1, sendId: uuid() }); await cin(cs, 3); r = await ret(cs, 1); ok(r.ok && item(cs).cq === 2, 'only consigned: as before', [r, item(cs)]);
  /* ---- the page */
  const P4 = await order(a); await recv(P4, a, 5); set(`update inv_po set st='received' where id='${P4}'`);
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try { const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', timezoneId: 'Asia/Tehran' }); await c.route(/googleapis|gstatic/, r => r.abort()); const p = await c.newPage(); p.on('pageerror', e => PE.push(e.message.slice(0, 200)));
    await p.goto(h.url); await p.click('[data-lrole="inventory"]'); await p.fill('#lg_pw', A.PW.inventory); await p.click('#lgGo'); await W(3000); await p.evaluate(() => document.querySelectorAll('.hintc,#chgSheet').forEach(x => x.remove()));
    await p.evaluate(async () => { inventoryState.seg = 'po'; await pollInv(true); renderInv() }); await W(1200); ok(!!(await p.$(`[data-i2po="r:${P4}"]`)), 'the order with a rest has «دریافت کالا»');
    const sheet = id => p.evaluate(id => { openInvItem(inventoryState.items.find(x => x.id === id)); document.querySelector('[data-ivt="ret"]').click() }, id);
    let sent = 0; p.on('request', r => { if (/"action":"invMove"/.test(r.postData() || '')) sent++ });
    await sheet(m); const q0 = item(m).qty; await p.evaluate(() => document.getElementById('ivSave').click()); await W(900);
    ok(!sent && item(m).qty === q0 && /تأمین‌کننده را انتخاب/.test(await p.textContent('#ivMsg')), 'the form asks for the supplier before sending', [sent, await p.textContent('#ivMsg')]);
    await p.evaluate(s => { document.getElementById('ivSup').value = s; document.getElementById('ivSave').click() }, sup2); await W(1500); ok(item(m).qty === q0 - 1 && item(m).cq === 2, 'with the supplier it is recorded', item(m));
    await sheet(own); await p.evaluate(() => document.getElementById('ivSave').click()); await W(1500); ok(item(own).qty === 2, 'an item of one kind: no question', item(own));
  } finally { await b.close() }
} catch (e) { ok(false, 'exception ' + String(e && e.stack || e).slice(0, 700)) }
ok(!PE.length, 'no page errors', PE.slice(0, 3)); h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
