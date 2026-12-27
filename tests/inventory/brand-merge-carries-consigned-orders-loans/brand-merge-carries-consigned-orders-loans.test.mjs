// brand-merge-carries-consigned-orders-loans.test.mjs (server): «تطبیق با فهرست جراحی» that merges an old-brand item into the listed one (invCat op map).
// The consigned units keep their supplier and price, a debt already recorded on either item does not change (another supplier or price: refused, nothing
// written), and what is still to come — the rest of open orders, open loans — lands on the listed item.
// Run: node scripts/run-test.mjs tests/inventory/brand-merge-carries-consigned-orders-loans/brand-merge-carries-consigned-orders-loans.test.mjs
import { DatabaseSync } from 'node:sqlite'; import { start } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 600);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start();
try {
  const I = (a, b) => h.must('inventory', a, Object.assign({ by: 'انبار' }, b)), i3 = (op, b) => I('inv3', Object.assign({ op }, b));
  await h.must('manager', 'settings', { settings: { catalog: [{ b: 'JD', sys: '', g: 'ko', d: ['4', '4.5', '5'], l: ['8', '10', '12', '14'], h: [] }] } });
  const cat = (await I('invCat', { op: 'list' })).cat, T = cat.slice(0, 7); ok(T.length === 7, 'the surgery list has fixtures', cat.length);
  const sup = async n => (await I('invSup', { s: { name: n } })).id, A = await sup('تأمین الف'), B = await sup('تأمین ب');
  const mk = async (spec, n = 1) => (await I('invRecv', { r: { day: h.today(), lines: [{ spec: { kind: 'fix', ...spec }, n, price: 1000000 }] } })).id;
  const old = k => ({ b: 'OldBrand' + k, sys: '', d: T[k].d, l: T[k].l }), lst = k => ({ b: T[k].b, sys: T[k].sys, d: T[k].d, l: T[k].l });
  const map = (item, k) => h.call('inventory', 'invCat', { op: 'map', item, ...lst(k), by: 'انبار' });
  const row = async id => (await i3('consign', { from: h.today() })).rows.find(r => r.item === id);
  const q = id => h.sql(`select qty, cq, val, act, csup from inv_items where id='${id}'`)[0];
  const use = (item, n) => I('invMove', { type: 'out', item, n, note: 'x' });

  /* 1) supplier and price follow the units */
  { const o = await mk(old(0)), t = await mk(lst(0)); await use(o, 1); await use(t, 1); await i3('cin', { item: o, n: 4, sup: A, price: 700000 }); await use(o, 1);
    const r = await map(o, 0); ok(r.ok && r.merged, 'merge of an item with consigned units', r);
    let x = await row(t); ok(x && x.cq === 3 && x.sup === 'تأمین الف' && x.price === 700000, 'the listed item holds 3 consigned units of the same supplier and price', x);
    await use(t, 2); x = await row(t); ok(x.owed === 2 && x.val === 1400000, 'two used units: a debt of 1,400,000', x);
    const y = await row(o); ok(y && y.owed === 1 && y.val === 700000 && y.sup === 'تأمین الف', 'the unit used before the merge keeps its own debt', y);
    const c = await h.call('inventory', 'inv3', { op: 'cset', item: t, n: 2, price: 700000 }); ok(c.ok, 'settling needs no supplier', c); }
  /* 2) a debt on the listed item is not re-priced or moved to another supplier */
  { const o = await mk(old(1)), t = await mk(lst(1)); await use(t, 1); await i3('cin', { item: t, n: 2, sup: B, price: 500000 }); await use(t, 2); await i3('cin', { item: o, n: 3, sup: A, price: 700000 });
    const b0 = [q(o), q(t)], m0 = h.sql('select count(*) n from inv_moves')[0].n; let r = await map(o, 1);
    ok(r.ok === false && /امانی/.test(r.error || ''), 'another supplier with an open debt: refused', r);
    ok(J([q(o), q(t)]) === J(b0) && h.sql('select count(*) n from inv_moves')[0].n === m0, 'the refusal writes nothing'); const x = await row(t); ok(x.val === 1000000 && x.sup === 'تأمین ب', 'the debt is as recorded', x);
    await i3('cset', { item: t, n: 2, price: 500000 }); r = await map(o, 1); const y = await row(t); ok(r.ok && y.cq === 3 && y.sup === 'تأمین الف' && y.price === 700000, 'after settling it merges with the new supplier and price', [r, y]); }
  { const o = await mk(old(2)), t = await mk(lst(2)); await i3('cin', { item: t, n: 2, sup: A, price: 500000 }); await i3('cin', { item: o, n: 2, sup: A, price: 700000 }); let r = await map(o, 2); ok(r.ok === false, 'same supplier, another price: refused', r);
    await i3('cin', { item: t, n: 1, sup: A, price: 700000 }); r = await map(o, 2); const y = await row(t); ok(r.ok && y.cq === 5 && y.price === 700000, 'same supplier and price: merged', [r, y]); }
  { const o = await mk(old(4)), t = await mk(lst(4)); await use(t, 1); await i3('cin', { item: t, n: 2, sup: A }); await use(t, 2); await i3('cin', { item: o, n: 3, sup: A, price: 700000 }); let r = await map(o, 4); const x = await row(t);
    ok(r.ok === false && x.owed === 2 && x.val === 0, 'an open debt recorded without a price does not get the price of the merged units: refused', [r, x]);
    await i3('cset', { item: t, n: 2, price: 600000 }); r = await map(o, 4); const y = await row(t); ok(r.ok && y.cq === 3 && y.price === 700000 && y.owed === 0, 'after settling it merges', [r, y]); }
  /* consigned units given back to their supplier leave no debt */
  { const [ot, tt] = [{ b: 'OldBrand9', sys: '', d: cat[7].d, l: cat[7].l }, { b: cat[7].b, sys: cat[7].sys, d: cat[7].d, l: cat[7].l }], o = await mk(ot), t = await mk(tt); await use(t, 1); await i3('cin', { item: t, n: 2, sup: B, price: 500000 });
    await I('invMove', { type: 'ret', item: t, n: 2, sup: B, note: 'x' }); await i3('cin', { item: o, n: 3, sup: A, price: 700000 }); const x = await row(t); ok(q(t).qty === 0 && !(x && x.owed), 'the units are back with their supplier', [q(t), x]);
    const r = await h.call('inventory', 'invCat', { op: 'map', item: o, ...tt, by: 'انبار' }), y = await row(t); ok(r.ok && r.merged && y.cq === 3 && y.sup === 'تأمین الف' && y.owed === 0, 'nothing owed: it merges', [r, y]); }
  /* 3) open orders and loans */
  { const o = await mk(old(3), 10), t = await mk(lst(3)), po = async lines => (await I('invPo', { op: 'new', po: { sup: A, lines } })).id, get = async id => { const g = await I('invPo', { op: 'get', id }); return g.po.st + ' ' + g.lines.map(l => (l.item === o ? 'old' : l.item === t ? 'new' : '?') + l.qty + '/' + l.got + '@' + l.price).join(' ') };
    const recv = (id, item, n) => I('invRecv', { r: { po: id, day: h.today(), lines: [{ item, n, price: 1000000 }] } });
    const p1 = await po([{ item: o, n: 6, price: 11 }]), p2 = await po([{ item: o, n: 5, price: 12 }, { item: t, n: 2, price: 13 }]), p3 = await po([{ item: o, n: 1, price: 14 }]), p4 = await po([{ item: o, n: 3, price: 15 }]);
    await recv(p2, o, 2); await recv(p3, o, 1); await I('invPo', { op: 'cancel', id: p4, note: 'x' });
    const l1 = (await i3('loan', { item: o, n: 4, who: 'همکار' })).id, l2 = (await i3('loan', { item: o, n: 1, who: 'همکار ۲' })).id; await i3('loanret', { id: l2 }); await i3('loanret', { id: l1, n: 1 });
    const bal = id => h.sql(`select sum(delta) s from inv_moves where item='${id}'`)[0].s, r = await map(o, 3); ok(r.ok && r.merged, 'merge with open orders and a loan', r); const q0 = q(t).qty;
    ok(await get(p1) === 'open new6/0@11', 'untouched order: its line is the listed item now', await get(p1));
    ok(await get(p2) === 'partial old2/2@12 new2/0@13 new3/0@12', 'partly received order: what came stays, the rest is the listed item', await get(p2));
    ok(await get(p3) === 'received old1/1@14' && await get(p4) === 'cancel old3/0@15', 'closed orders stay as they were', [await get(p3), await get(p4)]);
    await recv(p1, t, 6); await recv(p2, t, 5); ok(/^received/.test(await get(p1)) && /^received/.test(await get(p2)), 'both orders close', [await get(p1), await get(p2)]);
    const s = await i3('loanret', { id: l1 }); ok(s.st === 'closed' && q(t).qty === q0 + 14, 'the orders and the returned loan are on the listed item', [s, q(t), q0]);
    ok(q(o).qty === 0 && q(o).act === 0 && !(await I('invCat', { op: 'list' })).orphans.some(x => x.id === o), 'the old item stays empty and hidden', q(o));
    ok(bal(o) === 0 && bal(t) === q(t).qty, 'the stock rows of both items add up to their stock', [bal(o), bal(t)]); }
  { const o = await mk(old(5)), t = await mk(lst(5)), po = async lines => (await I('invPo', { op: 'new', po: { sup: A, lines } })).id, st = async id => (await I('invPo', { op: 'get', id })).po.st;
    const recv = (id, item, n) => h.call('inventory', 'invRecv', { r: { po: id, day: h.today(), lines: [{ item, n, price: 1000000 }] }, by: 'انبار' });
    const p1 = await po([{ item: t, n: 2 }, { item: o, n: 5 }]), p2 = await po([{ item: o, n: 5 }]); await recv(p1, t, 7); await recv(p2, o, 2); await map(o, 5);
    ok(await st(p1) === 'received', 'an excess of the listed item covers the moved line: the order closes', await st(p1));
    const m0 = h.sql('select count(*) n from inv_moves')[0].n, r = await recv(p2, o, 3); ok(r.ok === false && /یکی شده/.test(r.error) && q(o).act === 0 && h.sql('select count(*) n from inv_moves')[0].n === m0, 'a receipt form opened before the merge: refused, the old item stays hidden', [r, q(o)]);
    ok((await recv(p2, t, 3)).ok && await st(p2) === 'received', 'opened again it is recorded and closes the order', await st(p2)); }
  /* an old order still waiting for an item merged before orders followed the merge can be received */
  { const o = await mk(old(6)), id = (await I('invPo', { op: 'new', po: { sup: A, lines: [{ item: o, n: 2 }] } })).id; const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.exec("update inv_items set act=0 where id='" + o + "'"); d.close();
    const r = await h.call('inventory', 'invRecv', { r: { po: id, day: h.today(), lines: [{ item: o, n: 2, price: 1000000 }] }, by: 'انبار' }); ok(r.ok && (await I('invPo', { op: 'get', id })).po.st === 'received', 'a hidden item that is still on the order is received', r); }
  /* 4) consigned units that are lent out while their item is merged come back as the supplier's, and nothing is owed for them */
  const pair = async (n, own) => { const o = await mk({ b: 'OldLent' + n, sys: '', d: cat[n].d, l: cat[n].l }), t = await mk({ b: cat[n].b, sys: cat[n].sys, d: cat[n].d, l: cat[n].l }, own);
    return [o, t, () => h.call('inventory', 'invCat', { op: 'map', item: o, b: cat[n].b, sys: cat[n].sys, d: cat[n].d, l: cat[n].l, by: 'انبار' })]; };
  const num = async id => { const r = await row(id); return [q(id).qty, q(id).cq, q(id).val, r ? r.owed : 0]; };
  const [n1, n2, n3] = [8, 9, 10];
  { const [o, t, merge] = await pair(n1, 2); await i3('cin', { item: o, n: 2, sup: A, price: 700000 }); const l = (await i3('loan', { item: o, n: 3, who: 'همکار' })).id;
    const r = await merge(); ok(r.ok && J(await num(o)) === J([0, 0, 0, 0]) && J(await num(t)) === J([2, 0, 2000000, 2]), 'merged while all is lent out: the open debt of the two units is on the listed item', [r, await num(o), await num(t)]);
    await i3('loanret', { id: l, n: 1 }); await i3('loanret', { id: l }); ok(J(await num(t)) === J([5, 2, 3000000, 0]) && J(await num(o)) === J([0, 0, 0, 0]), 'they are back as consigned units: own stock 3,000,000, nothing owed on either item', [await num(t), await num(o)]); }
  { const [o, t, merge] = await pair(n2, 2); await i3('cin', { item: o, n: 2, sup: A, price: 700000 }); const l = (await i3('loan', { item: o, n: 2, who: 'همکار' })).id; await i3('cset', { item: o, n: 1, price: 700000 });
    const r = await merge(); ok(r.ok && (await num(t))[3] === 1 && (await num(o))[3] === 0, 'one of two lent units is settled: only the other one moves, the old item never shows a negative debt', [r, await num(t), await num(o)]);
    await i3('loanret', { id: l }); const y = await num(t); ok(y[0] === 5 && y[1] === 1 && y[3] === 0 && (await num(o))[3] === 0, 'back: the unsettled unit is the supplier\'s, the settled one is the clinic\'s own', [y, await num(o)]); }
  { const [o, t, merge] = await pair(n3, 1); await i3('cin', { item: t, n: 1, sup: B, price: 500000 }); await i3('cin', { item: o, n: 1, sup: A, price: 700000 }); const l = (await i3('loan', { item: o, n: 2, who: 'همکار' })).id, debts = async () => { const f = r => [r.sup, r.owed, r.price, r.val]; return J([f(await row(o)), f(await row(t))]); };
    const b0 = await debts(), r = await merge(); ok(r.ok && r.merged && await debts() === b0 && J(await num(t)) === J([2, 1, 1000000, 0]), 'the listed item holds a lot of another supplier and price: merged, the debt and the price of both stay', [r, b0, await debts()]);
    await i3('loanret', { id: l }); ok(J(await num(t)) === J([4, 1, 3000000, 0]) && await debts() === b0, 'the loan comes back onto the listed item, the consigned unit there keeps its supplier and price', [await num(t), await debts()]); }
} catch (e) { bad++; console.log('FAIL ' + (e.stack || e)) } finally { h.stop() }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
