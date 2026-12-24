// shortage-cost.test.mjs (server): units used when the books have no stock for them.
// Such a use costs the average at once (material cost, cost per patient), the shortage is carried below zero at that cost and the receipt that
// covers it brings the value back; no use ever holds a value the wrong way round. A receipt without a price and a stock count settle a shortage the
// same way. Rows recorded before this rule keep their value, and the flow report closes at the stock value with them.
// Run: node scripts/run-test.mjs tests/inventory/shortage-cost/shortage-cost.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b });
const item = id => h.sql(`select qty, coalesce(cq,0) cq, avg, coalesce(val,0) val from inv_items where id='${id}'`)[0];
const moves = id => h.sql(`select type, delta, val, note from inv_moves where item='${id}' order by at, rowid`);
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
const newItem = async d => { const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZEN', sys: '', d, l: '8' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const recv = (id, n, price) => inv('invRecv', { r: { sup, inv: uuid().slice(0, 6), day: h.today(), lines: [{ item: id, n, price }] }, sendId: uuid() });
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
// one fixture of that size placed on one tooth
const surg = async (name, d) => { const id = await mk(name), q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  q.session.imp = { UR6: { b: 'IZEN', sys: '', g: 'ko', d, l: '8', ht: '', hs: '', rs: 'new' } }; for (const x of Object.values(q.session.s || {})) if (x && Array.isArray(x.sel)) x.sel = x.sel.filter(k => k === 'UR6'); await h.must('surgery', 'surgSave', q); return id };
const fin = async () => { const r = await h.must('manager', 'm1Rep', { from: h.today(), to: h.today() }); return { mat: r.mat.total, noCost: r.mat.noCost, profit: r.profit, rows: r.mat.rows } };
const all = async id => { const f = { f: { item: id } }, s = (await rep('stock', f)).rows[0], a = (await rep('asof', f)).rows[0], v = await rep('value', f), k = await rep('kardex', f), w = (await rep('flow', f)).rows[0]; return [s.val, a ? a.val : 0, v.total.close, k.close.v, w.cv, v.ok] };
let sup;
try {
  sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  // ---- one in stock, three patients the same day, the receipt typed afterwards
  { const id = await newItem('5.1'); await recv(id, 1, 10000000); const f0 = await fin(); for (const n of ['بیمار یک', 'بیمار دو', 'بیمار سه']) await surg(n, '5.1'); const f1 = await fin(), use = moves(id).filter(m => m.type === 'use');
    ok(J(use.map(m => m.val)) === J([-10000000, -10000000, -10000000]), '1.1 each of the three uses holds the cost of one fixture', use);
    ok(item(id).qty === -2 && item(id).val === -20000000, '1.2 the shortage of two is carried at its cost', item(id));
    ok(f1.mat - f0.mat === 30000000 && f1.noCost === f0.noCost && f1.profit - f0.profit === 150000000, '1.3 material cost of the day 30,000,000; profit of the three patients (180,000,000 received) 150,000,000', [f1.mat - f0.mat, f1.profit - f0.profit]);
    const bp = await rep('bypat', { f: { item: id } }), mg = (await rep('margin', {})).rows.filter(r => /^بیمار (یک|دو|سه)$/.test(r.name));
    ok(bp.rows.length === 3 && bp.rows.every(r => r.val === 10000000 && !r.est) && mg.length === 3 && mg.every(r => r.cost === 10000000), '1.4 every patient shows 10,000,000', [bp.rows.map(r => r.val), mg.map(r => r.cost)]);
    await recv(id, 5, 10000000); const f2 = await fin(), v = (await rep('value', { f: { item: id } })).total;
    ok(item(id).qty === 3 && item(id).val === 30000000 && !moves(id).some(m => m.type === 'adj' && Number(m.delta) === 0), '1.5 after the receipt of five: three left at 30,000,000, nothing left to settle', [item(id), moves(id).map(m => [m.type, m.delta, m.val])]);
    ok(f2.mat - f0.mat === 30000000 && v.buy === 60000000 && v.cogs === 30000000 && v.adj === 0 && v.close === 30000000 && v.diff === 0, '1.6 bought 60,000,000 = used 30,000,000 + left 30,000,000', v);
    ok(J(await all(id)) === J([30000000, 30000000, 30000000, 30000000, 30000000, true]), '1.7 stock, as-of, value, kardex and flow reports close at the same value', await all(id)); }
  // ---- a receipt smaller than the shortage, one more use, then the rest
  { const id = await newItem('5.2'); await recv(id, 1, 8000000); const f0 = await fin(); for (const n of ['بیمار چهار', 'بیمار پنج', 'بیمار شش']) await surg(n, '5.2'); await recv(id, 1, 12000000);
    ok(item(id).qty === -1 && item(id).val === -12000000, '2.1 one received at 12,000,000 while two were short: one still short, at the new price', item(id));
    await surg('بیمار هفت', '5.2'); const use = moves(id).filter(m => m.type === 'use'), f1 = await fin(), row = f1.rows.find(r => r.pat === 'بیمار هفت');
    ok(use.length === 4 && use.every(m => m.val < 0) && use[3].val === -12000000 && row && row.cost === 12000000, '2.2 the next use costs 12,000,000, no use holds a value the wrong way round', [use.map(m => m.val), row]);
    ok(item(id).qty === -2 && item(id).val === -24000000, '2.3 two short at 12,000,000', item(id));
    await recv(id, 5, 12000000); const v = (await rep('value', { f: { item: id } })).total, f2 = await fin();
    ok(item(id).qty === 3 && item(id).val === 36000000, '2.4 after the receipt of five: three left at 36,000,000', item(id));
    ok(f2.mat - f0.mat === 36000000 && v.buy === 80000000 && v.cogs === 36000000 && v.adj === -8000000 && v.close === 36000000 && v.diff === 0, '2.5 bought 80,000,000 = used 36,000,000 + price difference of the two short units 8,000,000 + left 36,000,000', [f2.mat - f0.mat, v]);
    ok(J(await all(id)) === J([36000000, 36000000, 36000000, 36000000, 36000000, true]), '2.6 all reports close at the same value', await all(id)); }
  // ---- the storekeeper issues by hand more than the books hold
  { const id = await newItem('5.3'); await recv(id, 1, 8000000); await inv('invMove', { type: 'out', item: id, n: 3, sendId: uuid() });
    ok(item(id).qty === -2 && item(id).val === -16000000 && moves(id).find(m => m.type === 'out').val === -24000000, '3.1 an issue of three with one in stock: 24,000,000 out, two short', [item(id), moves(id).map(m => [m.type, m.delta, m.val])]);
    await recv(id, 1, 12000000); await inv('invMove', { type: 'waste', item: id, n: 1, note: 'شکسته', sendId: uuid() });
    ok(item(id).qty === -2 && item(id).val === -24000000 && moves(id).find(m => m.type === 'waste').val === -12000000, '3.2 waste while short: its cost, never a value the wrong way round', [item(id), moves(id).map(m => [m.type, m.delta, m.val])]);
    ok(J(await all(id)) === J([-24000000, -24000000, -24000000, -24000000, -24000000, true]), '3.3 all reports close at the same value', await all(id)); }
  // ---- a receipt typed without a price on a shortage
  { const id = await newItem('5.4'); await recv(id, 1, 10000000); for (const n of ['بیمار هشت', 'بیمار نه', 'بیمار ده']) await surg(n, '5.4'); await recv(id, 3, '');
    ok(item(id).qty === 1 && item(id).val === 10000000, '4.1 three received without a price while two were short: the one on the shelf is worth 10,000,000', item(id));
    await surg('بیمار یازده', '5.4'); const use = moves(id).filter(m => m.type === 'use');
    ok(item(id).qty === 0 && item(id).val === 0 && use[3].val === -10000000, '4.2 the next fixture costs 10,000,000 and the item is empty', [item(id), use.map(m => m.val)]); }
  // ---- a stock count that finds units where the books had a shortage
  { const id = await newItem('5.5'); await recv(id, 1, 10000000); for (const n of ['بیمار دوازده', 'بیمار سیزده']) await surg(n, '5.5');
    await inv('invCount', { c: { lines: [{ item: id, n: 2 }] }, sendId: uuid() });
    ok(item(id).qty === 2 && item(id).val === 20000000, '5.1 a count of two on a shortage of one: two units at 20,000,000', [item(id), moves(id).map(m => [m.type, m.delta, m.val])]);
    ok(J(await all(id)) === J([20000000, 20000000, 20000000, 20000000, 20000000, true]), '5.2 all reports close at the same value', await all(id)); }
  // ---- rows recorded before this rule: a use below zero without a value, an issue with a value the wrong way round
  { const id = await newItem('5.6'); await recv(id, 1, 10000000); for (const n of ['بیمار چهارده', 'بیمار پانزده', 'بیمار شانزده']) await surg(n, '5.6');
    h.sql(`update inv_moves set val=0 where item='${id}' and type='use' and val=-10000000 and rowid in (select rowid from inv_moves where item='${id}' and type='use' order by at desc, rowid desc limit 2)`); h.sql(`update inv_items set val=0 where id='${id}'`);
    const f0 = await fin(); await surg('بیمار هفده', '5.6'); const f1 = await fin(), use = moves(id).filter(m => m.type === 'use');
    ok(J(use.map(m => m.val)) === J([-10000000, 0, 0, -10000000]) && f1.mat - f0.mat === 10000000, '6.1 earlier uses keep their value, the new one costs one fixture', [use.map(m => m.val), f1.mat - f0.mat]);
    await inv('invCount', { c: { lines: [{ item: id, n: 1 }] }, sendId: uuid() }); ok(item(id).qty === 1 && item(id).val === 10000000, '6.2 a count of one on that item: one unit at 10,000,000', item(id));
    await inv('invMove', { type: 'out', item: id, n: 3, sendId: uuid() }); await recv(id, 3, '');
    ok(item(id).qty === 1 && item(id).val === 10000000, '6.3 short again, a receipt without a price: one unit at 10,000,000', item(id));
    const i2 = await newItem('5.7'); await recv(i2, 3, 10000000); await inv('invMove', { type: 'out', item: i2, n: 1, sendId: uuid() });
    h.sql(`update inv_moves set val=10000000 where item='${i2}' and type='out'`); h.sql(`update inv_items set val=val+20000000 where id='${i2}'`);
    ok(J(await all(i2)) === J([40000000, 40000000, 40000000, 40000000, 40000000, true]), '6.4 an earlier issue with a value the wrong way round: the flow report closes at the stock value', await all(i2)); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
