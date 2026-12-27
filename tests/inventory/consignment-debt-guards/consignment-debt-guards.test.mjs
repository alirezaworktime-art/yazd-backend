// consignment-debt-guards.test.mjs (server): a settlement of consigned units is accepted only up to what is owed and only with a supplier who left consigned units
// of the item, so the debt never goes below zero. A consigned receipt is accepted whatever the price or supplier of the lots before it: it changes
// neither how many used units are owed nor what is settled.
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
  const C = (await inv('invSup', { s: { name: 'شرکت ج' } })).id, held = async id => (await con(id)).slice(1, 3);
  // ---- later lots while one unit is used and not settled
  { const id = await fresh('3.5'); await i3('cin', { item: id, sup: A, n: 5, price: 9000000 }); await inv('invMove', { type: 'out', item: id, n: 1, sendId: uuid() });
    ok(J(await con(id)) === J(['شرکت الف', 4, 1, 9000000, 9000000]), '1.0 five consigned at 9,000,000, one used: 9,000,000 owed to supplier A', await con(id));
    let r = await no('cin', { item: id, sup: A, n: 2, price: 12000000 }); ok(r.ok && J(await held(id)) === J([6, 1]), '1.1 a lot of the same supplier at 12,000,000: accepted, still one unit owed', [r, await con(id)]);
    r = await no('cin', { item: id, sup: B, n: 2, price: 7000000 }); ok(r.ok && J(await held(id)) === J([8, 1]), '1.2 a lot of another supplier at 7,000,000: accepted, still one unit owed', [r, await con(id)]);
    r = await no('cin', { item: id, sup: B, n: 1, price: '' }); ok(r.ok && J(await held(id)) === J([9, 1]), '1.3 a lot without a price: accepted', [r, await con(id)]);
    const b = await con(id); r = await no('cin', { item: id, sup: B, n: 1, price: -5 }); ok(r.ok === false && J(await con(id)) === J(b), '1.4 a price below zero: refused, nothing written', [r, await con(id)]);
    // ---- settlement
    r = await no('cset', { item: id, n: 4, price: 9000000 }); ok(r.ok === false && /مانده/.test(r.error || '') && sets(id).n === 0, '2.1 settling four when one is owed: refused', [r, sets(id)]);
    r = await no('cset', { item: id, sup: C, n: 1, price: 9000000 }); ok(r.ok === false && /شرکت ج/.test(r.error || '') && sets(id).n === 0, '2.2 settling with a supplier who left no consigned units of the item: refused', [r, sets(id)]);
    r = await no('cset', { item: id, n: 1, price: -9000000 }); ok(r.ok === false && sets(id).n === 0, '2.3 a price below zero: refused', [r, sets(id)]);
    const bare = await fresh('4'); r = await no('cset', { item: bare, n: 1, price: 1000 }); ok(r.ok === false && sets(bare).n === 0, '2.4 an item that never had consigned units: refused', [r, sets(bare)]);
    r = await no('cset', { item: id, sup: A, n: 1, price: 9000000 }); const w = h.sql(`select sup, n, price from inv_cset where item='${id}'`);
    ok(r.ok && J(await held(id)) === J([9, 0]) && J(w) === J([{ sup: A, n: 1, price: 9000000 }]), '2.5 the used unit is settled with supplier A at 9,000,000 although a lot of supplier B came later: nothing owed', [r, await con(id), w]);
    r = await no('cset', { item: id, n: 1, price: 9000000 }); ok(r.ok === false && sets(id).units === 1 && (await con(id))[2] === 0, '2.6 settling once more: refused, the debt never goes below zero', [r, await con(id)]);
    await inv('invMove', { type: 'out', item: id, n: 1, sendId: uuid() }); r = await no('cset', { item: id, n: 1, price: 7000000 }); const z = h.sql(`select count(*) n from inv_cset where item='${id}' and sup='${B}' and price=7000000`)[0].n;
    ok(r.ok && J(await held(id)) === J([8, 0]) && z === 1, '2.7 without a name the settlement is with the supplier of the last lot', [r, await con(id)]); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
