// consignment-debt-guards.test.mjs (server): the debt for consigned units already used stays with its supplier and its price.
// While an item still holds consigned units or an unsettled debt, a consigned receipt from another supplier or at another price is refused (it would
// re-price and re-assign what is owed); the same supplier at the same price, or without a price, is accepted. A settlement is accepted only up to
// what is owed and only with the item's consignment supplier, so the debt never goes below zero.
// Run: node scripts/run-test.mjs tests/inventory/consignment-debt-guards/consignment-debt-guards.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b }), no = (op, b = {}) => h.call('inventory', 'inv3', { op, by: 'انبار', sendId: uuid(), ...b });
const con = async id => { const r = (await h.must('inventory', 'inv3', { op: 'consign' })).rows.find(r => r.item === id) || {}; return [r.sup || '', r.cq || 0, r.owed || 0, r.price || 0, r.val || 0] };
const fresh = async d => { const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZC', sys: 'S', d, l: '10' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const sets = id => h.sql(`select count(*) n, coalesce(sum(n),0) units from inv_cset where item='${id}'`)[0];
try {
  const A = (await inv('invSup', { s: { name: 'شرکت الف' } })).id, B = (await inv('invSup', { s: { name: 'شرکت ب' } })).id;
  // ---- a second consigned receipt while one unit is used and not settled
  { const id = await fresh('3.5'); await i3('cin', { item: id, sup: A, n: 5, price: 9000000 }); await inv('invMove', { type: 'out', item: id, n: 1, sendId: uuid() });
    ok(J(await con(id)) === J(['شرکت الف', 4, 1, 9000000, 9000000]), '1.0 five consigned at 9,000,000, one used: 9,000,000 owed to supplier A', await con(id));
    let r = await no('cin', { item: id, sup: A, n: 2, price: 12000000 }); ok(r.ok === false && /قیمت 9,000,000 تومان/.test(r.error || '') && J(await con(id)) === J(['شرکت الف', 4, 1, 9000000, 9000000]), '1.1 the same supplier at 12,000,000: refused with the price that is owed, the debt stays 9,000,000', [r, await con(id)]);
    r = await no('cin', { item: id, sup: B, n: 2, price: 7000000 }); const r2 = await no('cin', { item: id, sup: B, n: 2, price: 9000000 });
    ok(r.ok === false && r2.ok === false && /شرکت الف/.test(r.error || '') && J(await con(id)) === J(['شرکت الف', 4, 1, 9000000, 9000000]), '1.2 another supplier, at any price: refused, the debt stays with supplier A', [r, r2, await con(id)]);
    await i3('cin', { item: id, sup: A, n: 2, price: 9000000 }); await i3('cin', { item: id, sup: A, n: 1, price: '' });
    ok(J(await con(id)) === J(['شرکت الف', 7, 1, 9000000, 9000000]), '1.3 the same supplier at the same price, and without a price: accepted, the debt unchanged', await con(id));
    r = await no('cin', { item: id, sup: A, n: 1, price: -5 }); ok(r.ok === false && J(await con(id)) === J(['شرکت الف', 7, 1, 9000000, 9000000]), '1.4 a price below zero: refused', [r, await con(id)]);
    // ---- settlement
    r = await no('cset', { item: id, n: 4, price: 9000000 }); ok(r.ok === false && /مانده/.test(r.error || '') && sets(id).n === 0, '2.1 settling four when one is owed: refused', [r, sets(id)]);
    r = await no('cset', { item: id, sup: B, n: 1, price: 9000000 }); ok(r.ok === false && /شرکت الف/.test(r.error || '') && sets(id).n === 0, '2.2 settling with another supplier: refused', [r, sets(id)]);
    r = await no('cset', { item: id, n: 1, price: -9000000 }); ok(r.ok === false && sets(id).n === 0, '2.3 a price below zero: refused', [r, sets(id)]);
    const bare = await fresh('4'); r = await no('cset', { item: bare, n: 1, price: 1000 }); ok(r.ok === false && sets(bare).n === 0, '2.4 an item that never had consigned units: refused', [r, sets(bare)]);
    await i3('cset', { item: id, sup: A, n: 1, price: 9000000 }); ok(J(await con(id)) === J(['شرکت الف', 7, 0, 9000000, 0]) && sets(id).units === 1, '2.5 settling the one unit owed: nothing owed', [await con(id), sets(id)]);
    r = await no('cset', { item: id, n: 1, price: 9000000 }); ok(r.ok === false && sets(id).units === 1 && (await con(id))[2] === 0, '2.6 settling once more: refused, the debt never goes below zero', [r, await con(id)]);
    // ---- once nothing consigned is left and nothing is owed, another supplier and price are accepted
    r = await no('cin', { item: id, sup: B, n: 1, price: 7000000 }); ok(r.ok === false, '3.1 consigned units of supplier A still in the store: supplier B refused', r);
    await inv('invMove', { type: 'ret', item: id, n: 7, sendId: uuid() }); ok(J((await con(id)).slice(1, 3)) === J([0, 0]), '3.2 the seven unused units go back to supplier A: nothing consigned, nothing owed', await con(id));
    await i3('cin', { item: id, sup: B, n: 3, price: 7000000 }); await inv('invMove', { type: 'out', item: id, n: 1, sendId: uuid() });
    ok(J(await con(id)) === J(['شرکت ب', 2, 1, 7000000, 7000000]), '3.3 supplier B at 7,000,000 is accepted then, and one used unit is owed to B at 7,000,000', await con(id)); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
