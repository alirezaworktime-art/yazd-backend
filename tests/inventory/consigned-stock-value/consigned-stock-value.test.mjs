// consigned-stock-value.test.mjs (server): the supplier's (consigned) units in the store have no value and are not a purchase, in every report.
// The age report values only our own units (its total is the stock report's when all receipts have one price); the purchase, supplier and price
// reports and the «last purchase» of the low-stock and order-suggestion reports leave a consigned receipt out.
// Run: node scripts/run-test.mjs tests/inventory/consigned-stock-value/consigned-stock-value.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b });
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
try {
  const A = (await inv('invSup', { s: { name: 'شرکت الف' } })).id, B = (await inv('invSup', { s: { name: 'شرکت ب' } })).id, spec = { kind: 'fix', b: 'IZD', sys: 'S', d: '4', l: '10' };
  await inv('invRecv', { r: { sup: A, inv: 'F-1', day: h.today(), lines: [{ spec, n: 2, price: 10000000 }] }, sendId: uuid() }); const id = h.sql(`select id from inv_items where b='IZD'`)[0].id, f = { f: { item: id } };
  await i3('cin', { item: id, sup: B, n: 5, price: 9000000 }); await inv('invItem', { id, min: 20 });
  const st = (await rep('stock', f)).rows[0], ag = (await rep('age', f)).rows[0];
  ok(st.qty === 7 && st.val === 20000000, '1.0 two own units at 10,000,000 and five consigned: the stock report says 7 units, 20,000,000', st);
  ok(ag.qty === 7 && ag.b1 === 7 && ag.nd === 0 && ag.val === 20000000, '1.1 the age report: 7 units of this month, value 20,000,000 (our own two)', ag);
  // the store list carries the same value for the page (only for the roles that see prices)
  const mine = (await inv('invGet', {})).items.find(i => i.id === id), theirs = (await h.must('surgery', 'invGet', {})).items.find(i => i.id === id);
  ok(mine.val === st.val && theirs && !('val' in theirs) && !('avg' in theirs), '1.2 the store list: value 20,000,000 for the storekeeper, no cost or value for the surgery room', [mine, theirs]);
  const buy = await rep('buy', f), bi = buy.byItem[0];
  ok(buy.rows.length === 1 && buy.rows[0].n === 2 && buy.rows[0].val === 20000000 && J(buy.bySup.map(s => [s.name, s.n, s.val])) === J([['شرکت الف', 2, 20000000]]), '2.1 purchases: one row, 2 units, 20,000,000, supplier A only', [buy.rows, buy.bySup]);
  ok(bi.n === 2 && bi.val === 20000000 && bi.avgp === 10000000 && bi.last === 10000000 && bi.min === 10000000, '2.2 purchases of the item: 2 units, average price 10,000,000', bi);
  let bs = (await rep('bysup', f)).rows; ok(J(bs.map(s => [s.name, s.n, s.val, s.retn, s.net])) === J([['شرکت الف', 2, 20000000, 0, 20000000]]), '2.3 purchases by supplier: supplier A 20,000,000, the consignment supplier not listed', bs);
  const pr = await rep('price', f); ok(pr.rows.length === 1 && pr.rows[0].last === 10000000 && pr.rows[0].n === 2 && pr.rows[0].chg === 0 && J(pr.bySup.map(s => s.supName)) === J(['شرکت الف']), '2.4 price report: last price 10,000,000, no change, supplier A only', pr);
  const lo = (await rep('low', f)).rows[0], sg = (await rep('suggest', f)).rows[0];
  ok(lo && lo.supName === 'شرکت الف' && lo.price === 10000000 && sg && sg.supName === 'شرکت الف' && sg.price === 10000000, '2.5 low stock and order suggestion: last purchase from supplier A at 10,000,000', [lo, sg]);
  // a consigned unit goes back to its supplier: not a return of something bought
  await inv('invMove', { type: 'ret', item: id, n: 1, sup: B, sendId: uuid() }); bs = (await rep('bysup', f)).rows; const a2 = (await rep('age', f)).rows[0];
  ok(J(bs.map(s => [s.name, s.n, s.val, s.retn, s.retv])) === J([['شرکت الف', 2, 20000000, 0, 0]]) && a2.qty === 6 && a2.val === 20000000, '3.1 one consigned unit back to its supplier: no purchase return, the age report 6 units and 20,000,000', [bs, a2]);
  // one of our own goes back to the supplier it was bought from
  await inv('invMove', { type: 'ret', item: id, n: 1, sup: A, sendId: uuid() }); bs = (await rep('bysup', f)).rows; const a3 = (await rep('age', f)).rows[0], s3 = (await rep('stock', f)).rows[0];
  ok(J(bs.map(s => [s.name, s.n, s.val, s.retn, s.retv, s.net])) === J([['شرکت الف', 2, 20000000, 1, 10000000, 10000000]]) && a3.qty === 5 && a3.val === 10000000 && s3.val === 10000000, '3.2 one of our own back to supplier A: a return of 10,000,000, age and stock reports 10,000,000', [bs, a3, s3]);
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
