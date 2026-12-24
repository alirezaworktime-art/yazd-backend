// consignment-loans-prices.test.mjs (server): supplier (consigned) units, loans and prices in the store.
// The debt to a supplier counts only units really used: not units given back to him, not a session saved again, not a loan that came back. A loan is
// neither a purchase nor consumption. A repeated send is recorded once. A cost typed later does not move the value of stock that has a price.
// Run: node scripts/run-test.mjs tests/inventory/consignment-loans-prices/consignment-loans-prices.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b });
const item = id => h.sql(`select qty, coalesce(cq,0) cq, avg, coalesce(val,0) val from inv_items where id='${id}'`)[0];
const con = async id => (await h.must('inventory', 'inv3', { op: 'consign' })).rows.find(r => r.item === id) || { used: 0, owed: 0, val: 0 };
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
const fresh = async (b, d, n = 0, price) => { const spec = { kind: 'fix', b, sys: 'S', d, l: '10' }; if (n) return (await inv('invMove', { type: 'in', spec, n, price, sendId: uuid() })).id;
  const id = (await inv('invMove', { type: 'in', spec, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0; return q };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
try {
  const sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  // ---- units given back to the supplier
  { const id = await fresh('IZA', '3.5'); await i3('cin', { item: id, sup, n: 5, price: 1000 }); await inv('invMove', { type: 'ret', item: id, n: 2, sendId: uuid() });
    const c = await con(id); ok(item(id).cq === 3 && c.used === 0 && c.owed === 0 && c.val === 0, '2.1 two unused units given back: 3 consigned left, nothing owed', [item(id), c]); }
  // ---- our own units given back to the supplier they were bought from, while another supplier's consigned units are in the store
  { const s2 = (await inv('invSup', { s: { name: 'تأمین‌کننده ب' } })).id, id = await fresh('IZA', '4', 5, 100); await i3('cin', { item: id, sup, n: 3, price: 1000 }); await inv('invMove', { type: 'ret', item: id, n: 2, sup: s2, sendId: uuid() });
    let c = await con(id); ok(item(id).qty === 6 && item(id).cq === 3 && item(id).val === 300 && c.owed === 0, '2.1 own units given back to their supplier: the consigned ones stay', [item(id), c]);
    await inv('invMove', { type: 'ret', item: id, n: 1, sup, sendId: uuid() }); c = await con(id); ok(item(id).cq === 2 && item(id).val === 300 && c.owed === 0, '2.1 a consigned unit given back to its supplier', [item(id), c]);
    h.sql(`insert into inv_moves (id,item,delta,qty,type,at,by,note,ref,sup,val,day,cu) values ('old-1','${id}',-1,4,'ret','${new Date().toISOString()}','x','','','${s2}',0,'${h.today()}',1)`); c = await con(id); ok(c.owed === 1, '2.1 an old return to another supplier that took a consigned unit: still owed', c); }
  // ---- a session with consigned fixtures, saved again, deleted, restored
  { const P = await mk('بیمار الف'), q0 = body(P, 'بیمار الف').session.imp, m = Object.values(q0)[0], F = { kind: 'fix', b: m.b, sys: m.sys, d: m.d, l: m.l };
    const per = Object.values(q0).filter(x => x.b === m.b && x.sys === m.sys && x.d === m.d && x.l === m.l).length;
    const id = (await inv('invMove', { type: 'in', spec: F, n: 1, price: 100, sendId: uuid() })).id; await inv('invMove', { type: 'out', item: id, n: 1, sendId: uuid() }); await i3('cin', { item: id, sup, n: 10, price: 1000 });
    await h.must('surgery', 'surgSave', body(P, 'بیمار الف')); const want = async t => { const i = item(id), c = await con(id); ok(i.qty === 10 - per && i.cq === 10 - per && i.val === 0 && c.owed === per && c.val === per * 1000, t, [per, i, c]) };
    await want('2.2 a session took consigned fixtures: they are owed'); for (const k of [1, 2]) { await h.must('surgery', 'surgEdit', { ...body(P, 'بیمار الف'), n: 1 }); await want('2.2 the same session saved again (' + k + '): the same debt, no value of our own') }
    { const q = body(P, 'بیمار الف'); q.dupOk = 1; await h.must('staff', 'toSurgery', { id: P }); await h.must('surgery', 'surgSave', q); const c1 = await con(id); await h.must('manager', 'surgDrop', { id: P, n: 2, why: 'تکراری', by: 'مدیر', sendId: uuid() }); ok(c1.owed === 2 * per, '2.2 the session recorded twice', c1); await want('2.2 the repeated session removed: the same debt') }
    { const full = body(P, 'بیمار الف').session, less = body(P, 'بیمار الف').session, t = Object.keys(q0).find(k => { const x = q0[k]; return x.b === m.b && x.sys === m.sys && x.d === m.d && x.l === m.l }); delete less.imp[t]; for (const x of Object.values(less.s || {})) if (x && Array.isArray(x.sel)) x.sel = x.sel.filter(k => k !== t);
      const fix = session => h.must('manager', 'surgFix', { id: P, n: 1, session, actual: 1000000, by: 'مدیر', sendId: uuid() }); await fix(less); const i = item(id), c = await con(id); ok(i.qty === 11 - per && i.cq === 11 - per && i.val === 0 && c.owed === per - 1, '2.2 the manager takes one fixture off the session: it is consigned again', [per, i, c]);
      await fix(full); await want('2.2 the manager puts it back: owed again'); }
    const del = await h.must('manager', 'm1Rep', { op: 'ptDel', id: P, by: 'مدیر' }); { const i = item(id), c = await con(id); ok(i.qty === 10 && i.cq === 10 && i.val === 0 && c.owed === 0, '2.2 file deleted: all consigned units back, nothing owed', [i, c]) }
    await h.must('manager', 'm1Rep', { op: 'ptRest', tid: del.trash, by: 'مدیر' }); await want('2.2 file restored: owed again'); }
  // ---- owner, 2026-12-24: the stock of a consigned item raised by hand (bought in or counted) is our own; what is owed to the supplier stays
  { const id = await fresh('IZC', '3.5'); await i3('cin', { item: id, sup, n: 5, price: 1000 }); await inv('invMove', { type: 'out', item: id, n: 2, sendId: uuid() }); const c0 = await con(id), q0 = item(id); await inv('invMove', { type: 'adj', item: id, n: q0.qty + 4, sendId: uuid() }); let c = await con(id), q = item(id);
    ok(c0.owed === 2 && q.qty === q0.qty + 4 && q.cq === q0.cq && J(c) === J(c0), 'the stock raised by a count: the consignment debt is the same', [q0, q, c0, c]); await inv('invMove', { type: 'in', item: id, n: 3, price: 700, sendId: uuid() }); c = await con(id); q = item(id); ok(q.qty === q0.qty + 7 && q.cq === q0.cq && J(c) === J(c0), 'raised by an entry of our own: the same', [q, c]); }
  // ---- a consigned unit lent and returned; own and consigned units mixed
  { const id = await fresh('IZB', '3.5', 2, 100); await i3('cin', { item: id, sup, n: 3, price: 1000 }); const b0 = item(id), l = await i3('loan', { item: id, n: 1, who: 'کلینیک' }); await i3('loanret', { id: l.id });
    const c = await con(id); ok(J(item(id)) === J(b0) && c.owed === 0, '2.3 a consigned unit lent and returned: item and debt as before', [b0, item(id), c]);
    const l2 = await i3('loan', { item: id, n: 4, who: 'کلینیک' }); ok(item(id).cq === 0 && item(id).val === 100, '2.3 four lent: three consigned, one ours', item(id)); await i3('loanret', { id: l2.id, n: 2 }); await i3('loanret', { id: l2.id, n: 2 });
    ok(J(item(id)) === J(b0) && (await con(id)).owed === 0, '2.3 returned in two parts: as before', [b0, item(id)]); }
  // ---- a loan is no purchase and no consumption
  { const id = await fresh('IZC', '4', 0), f = { f: { item: id } }; await inv('invRecv', { r: { sup, inv: '1', day: h.today(), lines: [{ item: id, n: 10, price: 200 }] }, sendId: uuid() });
    const l = await i3('loan', { item: id, n: 8, who: 'کلینیک' });
    { const v = await rep('value', f), s = await rep('suggest', f), k = await rep('kpi', f); ok(v.total.cogs === 0 && v.ok && v.total.close === 400 && !s.rows.some(x => x.used) && k.cur.cogs === 0, '2.4 open loan: not consumption, the value report still adds up', [v.total, s.rows, k.cur]) }
    await i3('loanret', { id: l.id });
    const s = await rep('suggest', { ...f, p: { n: 7, cover: 60 } }), by = await rep('bysup', f), buy = await rep('buy', f), v = await rep('value', f), low = await rep('flow', f), age = await rep('age', f);
    ok(!s.rows.length, '2.4 no order is suggested', s.rows); ok(by.rows.every(r => r.sup === sup || r.val === 0) && by.rows.find(r => r.sup === sup).val === 2000, '2.4 purchases by supplier: only the invoice', by.rows);
    ok(buy.rows.filter(r => r.n === 8).length === 0 && buy.rows.some(r => r.n === 10 && r.val === 2000), '2.4 purchase list: only the invoice', buy.rows); ok(v.total.buy === 2000 && v.total.cogs === 0 && v.total.adj === 0 && v.ok && v.total.close === 2000, '2.4 value report', v.total);
    ok(low.rows[0].outq === 0 && low.rows[0].inq === 11 && low.rows[0].cq === 10, '2.4 flow: the loan cancels out', low.rows[0]); ok(age.rows[0].val === 2000 && age.rows[0].qty === 10, '2.4 age of stock', age.rows);
    for (const k of ['bybrand', 'monthly', 'abc']) { const r = await rep(k, f); ok(!r.rows.some(x => x.val || x.n), '2.4 ' + k + ': no consumption', r.rows) }
    await inv('invItem', { id, min: 50 }); const s2 = await rep('suggest', f); ok(s2.rows[0].sup === sup && s2.rows[0].price === 200, '2.4 the last purchase keeps its supplier and price', s2.rows);
    const ch = (await h.must('inventory', 'inv3', { op: 'chart' })).rows.find(r => r.item === id); ok(ch.used === 0, '2.4 chart: nothing used', ch); }
  // ---- a repeated send
  { const id = await fresh('IZD', '3.5'), twice = async b => { const s = { sendId: uuid(), ...b }; return [await i3(b.op, s), await i3(b.op, s)] };
    const [a, b] = await twice({ op: 'cin', item: id, sup, n: 5, price: 1000 }); ok(a.id === b.id && item(id).qty === 5 && item(id).cq === 5, '2.5 consigned receipt sent twice: once', item(id));
    const [c, d] = await twice({ op: 'loan', item: id, n: 1, who: 'کلینیک' }); ok(c.id === d.id && item(id).qty === 4 && h.sql(`select count(*) n from inv_loan where item='${id}'`)[0].n === 1, '2.5 loan sent twice: once', item(id));
    await twice({ op: 'cset', item: id, sup, n: 1, price: 1000 }); ok(h.sql(`select count(*) n from inv_cset where item='${id}'`)[0].n === 1, '2.5 settlement sent twice: once');
    await h.must('inventory', 'inv3', { op: 'cin', item: id, sup, n: 5, price: 1000 }); /* a page opened before the update sends no id */ ok(item(id).qty === 9, '2.5 a new receipt with the same numbers is recorded', item(id)); }
  // ---- a cost typed after the stock has a price; the cost that was there at the first price
  { const id = await fresh('IZEN', '3.5'), f = { f: { item: id } }; await inv('invMove', { type: 'in', item: id, n: 10, sendId: uuid() }); await inv('invMove', { type: 'in', item: id, n: 10, price: 200, sendId: uuid() });
    const cost = c => inv('invFin', { op: 'costSave', rows: [{ k: 'fix:IZEN', cost: c }] }), all = async () => { const s = (await rep('stock', f)).rows[0], a = (await rep('asof', f)).rows[0], v = await rep('value', f), k = await rep('kardex', f), w = await rep('flow', f); return [s.val, a.val, v.total.close, k.close.v, w.rows[0].cv, v.ok] };
    const want = J([4000, 4000, 4000, 4000, 4000, true]); ok(item(id).val === 4000 && J(await all()) === want, '2.6 value 20 x 200', [item(id), await all()]); await cost(300); ok(J(await all()) === want, '2.6 a cost typed later: the same value', await all());
    const i2 = await fresh('IZEN', '4'); await inv('invMove', { type: 'in', item: i2, n: 10, sendId: uuid() }); const g = { f: { item: i2 } }; ok((await rep('stock', g)).rows[0].val === 3000, '2.6 without a price: estimated with the cost table');
    await inv('invMove', { type: 'in', item: i2, n: 10, price: 200, sendId: uuid() }); ok((await rep('stock', g)).rows[0].val === 5000 && item(i2).val === 5000, '2.6 first price, earlier units valued with the cost table', item(i2)); await cost(700); ok((await rep('stock', g)).rows[0].val === 5000, '2.6 that value stays too', (await rep('stock', g)).rows[0]); await cost(300);
    // consigned units of an item without a price of its own
    const i4 = await fresh('IZEN', '5'), e = { f: { item: i4 } }; await i3('cin', { item: i4, sup, n: 5, price: 1000 }); await inv('invMove', { type: 'out', item: i4, n: 5, sendId: uuid() });
    const s = (await rep('stock', e)).rows[0], a = (await rep('asof', e)).rows, v = await rep('value', e); ok(s.qty === 0 && s.val === 0 && !a.length && v.total.cogs === 0 && v.total.close === 0 && v.ok, '2.7 consigned units without a price: no value in, none out', [s, a, v.total]); }
  // ---- receipt without a price
  { const id = await fresh('gx', '3', 10, 200); await inv('invMove', { type: 'in', item: id, n: 10, price: '', sendId: uuid() }); ok(item(id).avg === 200 && item(id).val === 4000, '2.11 an empty price enters at the current average', item(id)); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
