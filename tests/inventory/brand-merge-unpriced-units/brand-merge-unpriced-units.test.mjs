// brand-merge-unpriced-units.test.mjs (server): «تطبیق با فهرست جراحی» of an old item whose units were received without a price.
// The units come over to the listed item at the cost the reports already hold them at (the cost table; without one, the average of the listed item),
// so the stock, as-of and value reports say the same before and after the merge, nothing stays on the hidden old item when the stock is used up or
// when the cost table changes, and the average of the listed item is not pulled down by units entered at zero.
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
  await h.must('manager', 'settings', { settings: { catalog: [{ b: 'JD', sys: '', g: 'ko', d: ['4', '4.5', '5'], l: ['8', '10'], h: [] }] } });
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
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
