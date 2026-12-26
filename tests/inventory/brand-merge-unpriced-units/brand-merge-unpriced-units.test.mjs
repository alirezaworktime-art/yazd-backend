// brand-merge-unpriced-units.test.mjs (server): «تطبیق با فهرست جراحی» of an old item whose units were received without a price.
// The units come over to the listed item at the cost the reports already hold them at (the cost table; without one, the average of the listed item),
// so the stock, as-of and value reports say the same before and after the merge, nothing stays on the hidden old item when the stock is used up or
// when the cost table changes, and the average of the listed item is not pulled down by units entered at zero.
// The same holds when the listed item itself holds units without a price (they keep the value the reports hold them at; when nothing has a cost, all
// stay units without a price), and when one of the two items is short: the units of the other cover the shortage at their cost, as a receipt does.
// Run: node scripts/run-test.mjs tests/inventory/brand-merge-unpriced-units/brand-merge-unpriced-units.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b });
const item = id => { const i = h.sql(`select qty, avg, coalesce(val,0) val, act from inv_items where id='${id}'`)[0]; return [i.qty, i.avg === null ? null : Math.round(i.avg), i.val, i.act] };
const idOf = (b, d) => h.sql(`select id from inv_items where b='${b}' and d='${d}'`)[0].id;
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
const recv = (b, d, n, price) => inv('invRecv', { r: { day: h.today(), lines: [{ spec: { kind: 'fix', b, sys: '', d, l: '8' }, n, price }] }, sendId: uuid() });
// totals of the three reports for the two items of a case
const totals = async ids => { const sum = r => r.rows.filter(x => ids.includes(x.item)).reduce((a, x) => a + (x.val || 0), 0); let close = 0, fine = true;
  for (const id of ids) { const v = await rep('value', { f: { item: id } }); close += v.total.close; fine = fine && v.ok; } return [sum(await rep('stock')), sum(await rep('asof')), close, fine] };
try {
  await h.must('manager', 'settings', { settings: { catalog: ['JD', 'JK', 'JN', 'JQ', 'JV', 'JW'].map(b => ({ b, sys: '', g: 'ko', d: ['4', '4.5', '5'], l: ['8', '10'], h: [] })) } });
  // ---- the cost table has a cost for the old brand
  { await recv('JD', '4', 5, 10000000); await recv('JDold', '4', 3, ''); const lst = idOf('JD', '4'), old = idOf('JDold', '4');
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JDold', cost: 8000000 }] });
    const t0 = await totals([lst, old]); ok(J(t0) === J([74000000, 74000000, 74000000, true]), '1.0 before: 5 at 10,000,000 and 3 without a price at the cost table 8,000,000 = 74,000,000', t0);
    await inv('invCat', { op: 'map', item: old, b: 'JD', sys: '', d: '4', l: '8' }); const t1 = await totals([lst, old]), a = (await rep('asof')).rows.filter(x => x.item === old);
    ok(J(item(lst)) === J([8, 9250000, 74000000, 1]), '1.1 the listed item: 8 units, 74,000,000, average 9,250,000', item(lst));
    ok(J(t1) === J(t0) && !a.some(x => x.val), '1.2 stock, as-of and value reports say the same as before, nothing on the old item', [t0, t1, a]);
    const v = (await rep('value')), tot0 = v.total.close; await inv('invMove', { type: 'out', item: lst, n: 8, sendId: uuid() }); const t2 = await totals([lst, old]), v2 = await rep('value');
    ok(t2[0] === 0 && t2[1] === 0 && t2[2] === 0 && tot0 - v2.total.close === 74000000 && v2.ok, '1.3 all 8 issued: 74,000,000 out, nothing left in any report', [t2, tot0, v2.total]);
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JDold', cost: 15000000 }] }); const t3 = await totals([lst, old]);
    ok(t3[0] === 0 && t3[1] === 0 && t3[2] === 0, '1.4 the cost table changed afterwards: still nothing left', t3); }
  // ---- no cost in the cost table: the units take the average of the listed item
  { await recv('JD', '4.5', 2, 10000000); await recv('JEold', '4.5', 2, ''); const lst = idOf('JD', '4.5'), old = idOf('JEold', '4.5');
    await inv('invCat', { op: 'map', item: old, b: 'JD', sys: '', d: '4.5', l: '8' }); const t1 = await totals([lst, old]);
    ok(J(item(lst)) === J([4, 10000000, 40000000, 1]), '2.1 the listed item: 4 units at its own average, 40,000,000', item(lst));
    ok(t1[0] === 40000000 && t1[1] === 40000000 && t1[2] === 40000000, '2.2 the three reports say 40,000,000', t1);
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JEold', cost: 7000000 }] }); const t2 = await totals([lst, old]);
    ok(t2[0] === 40000000 && t2[1] === 40000000 && t2[2] === 40000000, '2.3 a cost typed for the old brand afterwards changes nothing', t2); }
  // ---- an old item that has a price moves with its own value, as before
  { await recv('JD', '5', 2, 10000000); await recv('JFold', '5', 2, 6000000); const lst = idOf('JD', '5'), old = idOf('JFold', '5');
    await inv('invCat', { op: 'map', item: old, b: 'JD', sys: '', d: '5', l: '8' }); const t1 = await totals([lst, old]);
    ok(J(item(lst)) === J([4, 8000000, 32000000, 1]) && J(item(old)) === J([0, 6000000, 0, 0]) && t1[0] === 32000000 && t1[1] === 32000000 && t1[2] === 32000000, '3.1 priced units: 20,000,000 + 12,000,000 = 32,000,000, average 8,000,000', [item(lst), item(old), t1]); }
  // ---- the listed item itself was received without a price; the cost table has a cost for both brands
  { await recv('JK', '4', 5, ''); await recv('JKold', '4', 3, ''); const lst = idOf('JK', '4'), old = idOf('JKold', '4');
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JK', cost: 10000000 }, { k: 'fix:JKold', cost: 8000000 }] });
    const t0 = await totals([lst, old]); ok(J(t0) === J([74000000, 74000000, 74000000, true]), '4.0 before: 5 at the cost table 10,000,000 and 3 at 8,000,000 = 74,000,000', t0);
    await inv('invCat', { op: 'map', item: old, b: 'JK', sys: '', d: '4', l: '8' }); const t1 = await totals([lst, old]);
    ok(J(item(lst)) === J([8, 9250000, 74000000, 1]) && J(t1) === J(t0), '4.1 the listed item keeps the value of its own units: 8 units, 74,000,000, the reports as before', [item(lst), t1]);
    await inv('invMove', { type: 'out', item: lst, n: 1, sendId: uuid() }); const m = h.sql(`select val from inv_moves where item='${lst}' order by at desc, rowid desc limit 1`)[0];
    ok(m.val === -9250000 && (await totals([lst, old]))[0] === 64750000, '4.2 one unit issued costs 9,250,000', [m, await totals([lst, old])]);
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JK', cost: 12000000 }, { k: 'fix:JKold', cost: 15000000 }] }); const t3 = await totals([lst, old]);
    ok(J(t3) === J([64750000, 64750000, 64750000, true]), '4.3 the cost table changed afterwards: the reports stay', t3); }
  // ---- nothing has a cost: the units move as units without a price and the listed item stays without an average
  { await recv('JN', '4', 5, ''); await recv('JNold', '4', 3, ''); const lst = idOf('JN', '4'), old = idOf('JNold', '4');
    await inv('invCat', { op: 'map', item: old, b: 'JN', sys: '', d: '4', l: '8' }); const t1 = await totals([lst, old]);
    ok(J(item(lst)) === J([8, null, 0, 1]) && J(item(old)) === J([0, null, 0, 0]) && J(t1) === J([0, 0, 0, true]), '5.1 8 units without a price, no average of zero', [item(lst), item(old), t1]);
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JN', cost: 10000000 }, { k: 'fix:JNold', cost: 7000000 }] }); const t2 = await totals([lst, old]), a = (await rep('asof')).rows.filter(x => x.item === old);
    ok(J(t2) === J([80000000, 80000000, 80000000, true]) && !a.some(x => x.val), '5.2 a cost typed afterwards values all 8 at the listed brand, nothing on the old item', [t2, a]);
    await recv('JN', '4', 2, 10000000); ok(J(item(lst)) === J([10, 10000000, 100000000, 1]), '5.3 a receipt of 2 at 10,000,000: 10 units, 100,000,000', item(lst)); }
  // ---- the listed item has no price and no cost in the table, the old item has a price: the listed units are valued at it in a row of their own
  { await recv('JQ', '4', 5, ''); await recv('JQold', '4', 2, 6000000); const lst = idOf('JQ', '4'), old = idOf('JQold', '4');
    await inv('invCat', { op: 'map', item: old, b: 'JQ', sys: '', d: '4', l: '8' }); const t1 = await totals([lst, old]), m = h.sql(`select delta, val, note from inv_moves where item='${lst}' order by at, rowid`).map(x => [x.delta, x.val]);
    ok(J(item(lst)) === J([7, 6000000, 42000000, 1]) && J(m) === J([[5, null], [0, 30000000], [2, 12000000]]) && J(t1) === J([42000000, 42000000, 42000000, true]), '6.1 7 units at 6,000,000 = 42,000,000 in the item and in the three reports', [item(lst), m, t1]); }
  // ---- the listed item is short by two: the units of the old item cover the shortage at their cost
  { await recv('JK', '4.5', 1, 10000000); const lst = idOf('JK', '4.5'); await inv('invMove', { type: 'out', item: lst, n: 3, sendId: uuid() }); await recv('JRold', '4.5', 3, 8000000); const old = idOf('JRold', '4.5');
    ok(J(item(lst)) === J([-2, 10000000, -20000000, 1]), '7.0 one bought at 10,000,000, three issued: short by two', item(lst));
    await inv('invCat', { op: 'map', item: old, b: 'JK', sys: '', d: '4.5', l: '8' }); const t1 = await totals([lst, old]), m = h.sql(`select delta, val from inv_moves where item='${lst}' order by at, rowid`).map(x => [x.delta, x.val]).slice(-2);
    ok(J(item(lst)) === J([1, 8000000, 8000000, 1]) && J(m) === J([[3, 24000000], [0, 4000000]]) && J(t1) === J([8000000, 8000000, 8000000, true]), '7.1 three units at 8,000,000 come over: one left, worth 8,000,000', [item(lst), m, t1]);
    await inv('invMove', { type: 'out', item: lst, n: 3, sendId: uuid() }); const u = h.sql(`select val from inv_moves where item='${lst}' order by at desc, rowid desc limit 1`)[0];
    ok(u.val === -24000000 && J(item(lst)) === J([-2, 8000000, -16000000, 1]), '7.2 the next three issued cost 24,000,000, nothing below the price paid', [u, item(lst)]); }
  // ---- the old item is short by two: the units of the listed item cover the shortage at their cost
  { await recv('JSold', '5', 1, 8000000); const old = idOf('JSold', '5'); await inv('invMove', { type: 'out', item: old, n: 3, sendId: uuid() }); await recv('JK', '5', 5, 10000000); const lst = idOf('JK', '5');
    await inv('invCat', { op: 'map', item: old, b: 'JK', sys: '', d: '5', l: '8' }); const t1 = await totals([lst, old]), m = h.sql(`select delta, val from inv_moves where item='${lst}' order by at, rowid`).map(x => [x.delta, x.val]).slice(-2);
    ok(J(item(lst)) === J([3, 10000000, 30000000, 1]) && J(m) === J([[-2, -16000000], [0, -4000000]]) && J(t1) === J([30000000, 30000000, 30000000, true]), '8.1 three units left at 10,000,000 each, none worth more than was paid', [item(lst), m, t1]); }
  // ---- nothing has a cost and the old item also holds consigned units: its own units move without a price, the consigned ones in a row of their own
  { const A = (await inv('invSup', { s: { name: 'شرکت الف' } })).id; await recv('JV', '4', 1, ''); await recv('JVold', '4', 2, ''); const lst = idOf('JV', '4'), old = idOf('JVold', '4');
    await inv('inv3', { op: 'cin', item: old, sup: A, n: 2, price: 9000000, sendId: uuid() }); await inv('invCat', { op: 'map', item: old, b: 'JV', sys: '', d: '4', l: '8' });
    const i = h.sql(`select qty, cq, avg, coalesce(val,0) val from inv_items where id='${lst}'`)[0];
    ok(J(i) === J({ qty: 5, cq: 2, avg: null, val: 0 }), '9.1 5 units, 2 of them consigned, no average', i);
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JV', cost: 10000000 }, { k: 'fix:JVold', cost: 7000000 }] }); const t2 = await totals([lst, old]);
    ok(J(t2) === J([30000000, 30000000, 30000000, true]), '9.2 a cost typed afterwards values the 3 own units, nothing for the consigned ones or the old item', t2); }
  // ---- the old item holds only consigned units, the listed item has units without a price: they stay without a price, not at an average of zero
  { const A = (await inv('invSup', { s: { name: 'شرکت ب' } })).id; await recv('JW', '4', 5, ''); await recv('JWold', '4', 1, 7000000); const lst = idOf('JW', '4'), old = idOf('JWold', '4'); await inv('invMove', { type: 'out', item: old, n: 1, sendId: uuid() });
    await inv('inv3', { op: 'cin', item: old, sup: A, n: 2, price: 9000000, sendId: uuid() }); await inv('invCat', { op: 'map', item: old, b: 'JW', sys: '', d: '4', l: '8' });
    ok(J(item(lst)) === J([7, null, 0, 1]), '10.1 5 own units without a price and 2 consigned: no average', item(lst));
    await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JW', cost: 10000000 }] }); const t1 = await totals([lst, old]);
    ok(J(t1) === J([50000000, 50000000, 50000000, true]), '10.2 a cost typed afterwards values the 5 own units', t1);
    await recv('JW', '4', 5, 10000000); ok(J(item(lst)) === J([12, 10000000, 100000000, 1]), '10.3 5 more at 10,000,000: 10 own units, 100,000,000', item(lst)); }
  // ---- the old item is short of units that never had a price (it also holds consigned units): the shortage leaves it with the cost the reports hold it at, and is counted once
  { const A = (await inv('invSup', { s: { name: 'شرکت ج' } })).id; await recv('JW', '4.5', 5, 10000000); await recv('JXold', '4.5', 1, ''); const lst = idOf('JW', '4.5'), old = idOf('JXold', '4.5'); await inv('invMove', { type: 'out', item: old, n: 2, sendId: uuid() });
    await inv('inv3', { op: 'cin', item: old, sup: A, n: 3, price: 9000000, sendId: uuid() }); await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'fix:JXold', cost: 8000000 }] });
    const t0 = await totals([lst, old]); ok(J(t0) === J([42000000, 42000000, 42000000, true]), '11.0 before: 5 at 10,000,000, one short at the cost table 8,000,000', t0);
    await inv('invCat', { op: 'map', item: old, b: 'JW', sys: '', d: '4.5', l: '8' }); const t1 = await totals([lst, old]), a = (await rep('asof')).rows.filter(x => x.item === old);
    ok(J(item(lst)) === J([7, 10000000, 40000000, 1]) && J(t1) === J([40000000, 40000000, 40000000, true]) && !a.some(x => x.val), '11.1 4 own units at 10,000,000 in every report, nothing on the old item', [item(lst), t1, a]); }
  // ---- the listed item is short of units that never had a price: the units that come over cover them at their own cost
  { await recv('JW', '5', 1, ''); const lst = idOf('JW', '5'); await inv('invMove', { type: 'out', item: lst, n: 3, sendId: uuid() }); await recv('JYold', '5', 3, 12000000); const old = idOf('JYold', '5');
    await inv('invCat', { op: 'map', item: old, b: 'JW', sys: '', d: '5', l: '8' }); const t1 = await totals([lst, old]);
    ok(J(item(lst)) === J([1, 12000000, 12000000, 1]) && J(t1) === J([12000000, 12000000, 12000000, true]), '12.1 one unit left at the 12,000,000 paid for it, in every report', [item(lst), t1]); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
