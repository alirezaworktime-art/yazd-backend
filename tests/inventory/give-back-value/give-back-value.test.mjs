// give-back-value.test.mjs (server): units that come back to the store come back at the value they left with, not at today's average.
// A deleted file, a fixture a correction takes off a session and a loan that returns bring back exactly what they took out; the average then follows
// the value. A file that is restored and a session saved again take the same value out again, so both are without effect on stock and cost.
// A use recorded before the shortage rule (no value) gives back no value while the item is still short.
// Units that come back onto an item gone short at another price cover the shortage as a receipt does: a row of its own holds the difference, the item
// value stays units × average and nothing on the shelf is worth more or less than was paid. A later use of the same patient, after another row of the
// item, costs the average.
// The same session saved again takes the units back out as they came in: an edit that changes nothing moves neither cost, stock, average nor the debt to a
// supplier, also when the item is short or empty at another price. A loan returns at its own value also after a brand merge moved it to the listed item.
// Run: node scripts/run-test.mjs tests/inventory/give-back-value/give-back-value.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b });
const item = id => { const i = h.sql(`select qty, coalesce(cq,0) cq, avg, coalesce(val,0) val from inv_items where id='${id}'`)[0]; i.avg = Math.round(i.avg); return i };
const moves = id => h.sql(`select type, delta, val, note from inv_moves where item='${id}' order by at, rowid`).map(m => [m.type, m.delta, m.val]);
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
const newItem = async d => { const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZEN', sys: '', d, l: '8' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const recv = (id, n, price) => inv('invRecv', { r: { sup, inv: uuid().slice(0, 6), day: h.today(), lines: [{ item: id, n, price }] }, sendId: uuid() });
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
// one fixture of that size placed on one tooth
const sess = (id, name, d, teeth) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  q.session.imp = {}; teeth.forEach(t => { q.session.imp[t] = { b: 'IZEN', sys: '', g: 'ko', d, l: '8', ht: '', hs: '', rs: 'new' } }); for (const x of Object.values(q.session.s || {})) if (x && Array.isArray(x.sel)) x.sel = x.sel.filter(k => teeth.includes(k)); return q };
const surg = async (name, d, teeth = ['UR6']) => { const id = await mk(name); await h.must('surgery', 'surgSave', sess(id, name, d, teeth)); return id };
const trash = p => h.sql(`select id from m33_trash where plan='${p}' order by at desc`)[0].id;
const mat = async () => (await h.must('manager', 'm1Rep', { from: h.today(), to: h.today() })).mat.total;
const all = async id => { const f = { f: { item: id } }, s = (await rep('stock', f)).rows[0], a = (await rep('asof', f)).rows[0], v = await rep('value', f), k = await rep('kardex', f), w = (await rep('flow', f)).rows[0]; return [s.val, a ? a.val : 0, v.total.close, k.close.v, w.cv, v.ok] };
const saved = p => JSON.parse(h.sql(`select surg from plans where id='${p}'`)[0].surg);
/* the session saved again the same day, unchanged or with a change */
const resave = async (p, change) => { const g = saved(p), s = JSON.parse(JSON.stringify(g.sessions[0])); if (change) change(s); await h.must('surgery', 'surgEdit', { id: p, n: 1, session: s, actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'دستیار', sendId: uuid() }) };
const netOf = (id, p) => h.sql(`select sum(val) v from inv_moves where item='${id}' and ref='${p}'`)[0].v; /* what the patient's units of an item cost */
let sup;
try {
  sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  // ---- a file deleted after a dearer receipt, then restored
  { const id = await newItem('6.1'); await recv(id, 2, 10000000); const m0 = await mat(), p = await surg('بیمار یک', '6.1'); await recv(id, 2, 14000000);
    ok(J(item(id)) === J({ qty: 3, cq: 0, avg: 12666667, val: 38000000 }) && (await mat()) - m0 === 10000000, '1.0 one used at 10,000,000, two more bought at 14,000,000', item(id));
    const d = await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: 4, cq: 0, avg: 12000000, val: 48000000 }) && J(moves(id).pop()) === J(['ret', 1, 10000000]), '1.1 the deleted file gives its fixture back at 10,000,000: four units, 48,000,000 as bought', [item(id), moves(id)]);
    ok((await mat()) - m0 === 0, '1.2 material cost of that patient is back to zero', (await mat()) - m0);
    ok(J(await all(id)) === J([48000000, 48000000, 48000000, 48000000, 48000000, true]), '1.3 all reports close at 48,000,000', await all(id));
    const T = h.sql(`select id from m33_trash where plan='${p}' order by at desc`)[0]; await h.must('manager', 'm1Rep', { op: 'ptRest', tid: T.id, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: 3, cq: 0, avg: 12666667, val: 38000000 }) && J(moves(id).pop()) === J(['use', -1, -10000000]) && (await mat()) - m0 === 10000000, '1.4 the restored file takes it again at 10,000,000: stock and cost as before the deletion', [item(id), moves(id), (await mat()) - m0, d]); }
  // ---- the manager changes the size of a fixture after a dearer receipt
  { const a = await newItem('6.2'), b = await newItem('6.3'); await recv(a, 2, 10000000); await recv(b, 2, 10000000); const m0 = await mat(), p = await surg('بیمار دو', '6.2'); await recv(a, 2, 14000000);
    const g = saved(p), s2 = JSON.parse(JSON.stringify(g.sessions[0])); s2.imp.UR6.d = '6.3';
    await h.must('manager', 'surgFix', { id: p, n: 1, session: s2, actual: g.actual, prs: g.prs, cnt: g.cnt, at0: 1, by: 'مدیر', sendId: uuid() });
    ok(J(item(a)) === J({ qty: 4, cq: 0, avg: 12000000, val: 48000000 }) && J(moves(a).pop()) === J(['use', 1, 10000000]), '2.1 the fixture taken off the session comes back at 10,000,000', [item(a), moves(a)]);
    ok(J(item(b)) === J({ qty: 1, cq: 0, avg: 10000000, val: 10000000 }) && (await mat()) - m0 === 10000000, '2.2 the other size costs 10,000,000: material cost of the patient unchanged', [item(b), (await mat()) - m0]);
    const q = await surg('بیمار سه', '6.2'); ok(J(item(a)) === J({ qty: 3, cq: 0, avg: 12000000, val: 36000000 }), '2.3 the next use of that size costs the average of what is in stock, 12,000,000', [item(a), q]); }
  // ---- a session saved again the same day after a dearer receipt
  { const id = await newItem('6.4'); await recv(id, 2, 10000000); const m0 = await mat(), p = await surg('بیمار چهار', '6.4'); await recv(id, 2, 14000000); const i0 = J(item(id)), g = saved(p);
    await h.must('surgery', 'surgEdit', { id: p, n: 1, session: JSON.parse(JSON.stringify(g.sessions[0])), actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'دستیار', sendId: uuid() });
    ok(J(item(id)) === i0 && (await mat()) - m0 === 10000000 && J(moves(id).slice(-2)) === J([['use', 1, 10000000], ['use', -1, -10000000]]), '3.1 an edit that changes nothing: back and out again at 10,000,000, stock and cost unchanged', [i0, item(id), moves(id)]); }
  // ---- the same with two fixtures of one size in the session, then the file deleted and restored
  { const id = await newItem('6.8'); await recv(id, 3, 10000000); const m0 = await mat(), p = await surg('بیمار ده', '6.8', ['UR6', 'UR5']); await recv(id, 3, 14000000); const i0 = J(item(id)), g = saved(p);
    await h.must('surgery', 'surgEdit', { id: p, n: 1, session: JSON.parse(JSON.stringify(g.sessions[0])), actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'دستیار', sendId: uuid() });
    ok(i0 === J({ qty: 4, cq: 0, avg: 13000000, val: 52000000 }) && J(item(id)) === i0 && (await mat()) - m0 === 20000000 && J(moves(id).slice(-4)) === J([['use', 1, 10000000], ['use', 1, 10000000], ['use', -1, -10000000], ['use', -1, -10000000]]), '3.2 two fixtures of one size: both back and out again at 10,000,000', [i0, item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); ok(J(item(id)) === J({ qty: 6, cq: 0, avg: 12000000, val: 72000000 }) && (await mat()) - m0 === 0, '3.3 the file deleted: six units, 72,000,000 as bought', [item(id), moves(id)]);
    const T = h.sql(`select id from m33_trash where plan='${p}' order by at desc`)[0]; await h.must('manager', 'm1Rep', { op: 'ptRest', tid: T.id, by: 'مدیر' });
    ok(J(item(id)) === i0 && (await mat()) - m0 === 20000000, '3.4 the file restored: stock and cost as before', [item(id), moves(id), (await mat()) - m0]); }
  // ---- a loan that returns after a dearer receipt, in two parts
  { const id = await newItem('6.5'); await recv(id, 2, 10000000); const l = await i3('loan', { item: id, n: 2, who: 'کلینیک دیگر' }); await recv(id, 2, 14000000); await i3('loanret', { id: l.id, n: 1 });
    ok(J(item(id)) === J({ qty: 3, cq: 0, avg: 12666667, val: 38000000 }), '4.1 one lent unit back: 10,000,000', [item(id), moves(id)]);
    await i3('loanret', { id: l.id }); const v = (await rep('value', { f: { item: id } })).total;
    ok(J(item(id)) === J({ qty: 4, cq: 0, avg: 12000000, val: 48000000 }) && v.adj === 0 && v.close === 48000000 && v.diff === 0, '4.2 both back: four units, 48,000,000 as bought, the loan left nothing behind', [item(id), v]);
    ok(J(await all(id)) === J([48000000, 48000000, 48000000, 48000000, 48000000, true]), '4.3 all reports close at 48,000,000', await all(id)); }
  // ---- a use beyond the stock is given back while the item is still short
  { const id = await newItem('6.6'); await recv(id, 1, 10000000); const m0 = await mat(); await surg('بیمار پنج', '6.6'); const p = await surg('بیمار شش', '6.6'); await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: 0, cq: 0, avg: 10000000, val: 0 }) && (await mat()) - m0 === 10000000 && J(moves(id).slice(-2)) === J([['use', -1, -10000000], ['ret', 1, 10000000]]), '5.1 the second fixture cost 10,000,000 and comes back at 10,000,000: nothing short, nothing left', [item(id), moves(id), (await mat()) - m0]); }
  // ---- uses recorded before the shortage rule (no value): given back while still short, and after a receipt settled the shortage
  { const id = await newItem('6.7'); await recv(id, 1, 10000000); await surg('بیمار هفت', '6.7'); const p = await surg('بیمار هشت', '6.7'), q = await surg('بیمار نه', '6.7');
    h.sql(`update inv_moves set val=0 where item='${id}' and type='use' and ref in ('${p}','${q}')`); h.sql(`update inv_items set val=0 where id='${id}'`);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 10000000, val: 0 }) && J(moves(id).pop()) === J(['ret', 1, 0]), '6.1 still short: the unit comes back without a value, as it left', [item(id), moves(id)]);
    await recv(id, 2, 10000000); ok(J(item(id)) === J({ qty: 1, cq: 0, avg: 10000000, val: 10000000 }), '6.2 a receipt of two settles the shortage: one unit at 10,000,000', [item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: q, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: 2, cq: 0, avg: 10000000, val: 20000000 }), '6.3 after that the other unit comes back at the average: two units, 20,000,000', [item(id), moves(id)]); }
  // ---- a file deleted while the item is short at another price: the unit that comes back covers the shortage
  { const id = await newItem('7.1'); await recv(id, 1, 10000000); const m0 = await mat(), a = await surg('بیمار یازده', '7.1'); await surg('بیمار دوازده', '7.1'); await recv(id, 1, 14000000); await surg('بیمار سیزده', '7.1');
    ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 14000000, val: -14000000 }), '7.0 three used, two bought (10,000,000 and 14,000,000): short by one, carried at 14,000,000', [item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: a, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: 0, cq: 0, avg: 14000000, val: 0 }) && J(moves(id).slice(-2)) === J([['ret', 1, 10000000], ['adj', 0, 4000000]]), '7.1 the first file deleted: its unit comes back at 10,000,000 and covers the shortage; an empty item has no value', [item(id), moves(id)]);
    ok(J(await all(id)) === J([0, 0, 0, 0, 0, true]), '7.2 all reports close at zero', await all(id));
    await recv(id, 2, 14000000); ok(J(item(id)) === J({ qty: 2, cq: 0, avg: 14000000, val: 28000000 }), '7.3 two bought at 14,000,000 are worth 28,000,000', item(id));
    const d = await surg('بیمار چهارده', '7.1'), e = await surg('بیمار پانزده', '7.1'), v = (await rep('value', { f: { item: id } })).total;
    ok(J(moves(id).slice(-2)) === J([['use', -1, -14000000], ['use', -1, -14000000]]) && J(item(id)) === J({ qty: 0, cq: 0, avg: 14000000, val: 0 }), '7.4 the next two patients cost 14,000,000 each', [moves(id), d, e]);
    ok((await mat()) - m0 === 52000000 && v.buy === 52000000 && v.cogs === 52000000 && v.adj === 0 && v.close === 0 && v.diff === 0, '7.5 four units bought for 52,000,000, four used: material cost 52,000,000, nothing left over', [(await mat()) - m0, v]); }
  // ---- a loan that returns onto an item short at another price
  { const id = await newItem('7.2'); await recv(id, 3, 14000000); const l = await i3('loan', { item: id, n: 3, who: 'کلینیک دیگر' }); await surg('بیمار شانزده', '7.2'); await surg('بیمار هفده', '7.2'); await recv(id, 1, 10000000);
    ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 10000000, val: -10000000 }), '8.0 all three lent, two used, one bought at 10,000,000: short by one', [item(id), moves(id)]);
    await i3('loanret', { id: l.id });
    ok(J(item(id)) === J({ qty: 2, cq: 0, avg: 14000000, val: 28000000 }) && J(moves(id).slice(-2)) === J([['in', 3, 42000000], ['adj', 0, -4000000]]), '8.1 the loan is back: one unit covers the shortage, two on the shelf at 14,000,000 each, as bought', [item(id), moves(id)]);
    ok(J(await all(id)) === J([28000000, 28000000, 28000000, 28000000, 28000000, true]), '8.2 all reports close at 28,000,000', await all(id));
    await surg('بیمار هجده', '7.2'); await surg('بیمار نوزده', '7.2'); const v = (await rep('value', { f: { item: id } })).total;
    ok(J(moves(id).slice(-2)) === J([['use', -1, -14000000], ['use', -1, -14000000]]) && J(item(id)) === J({ qty: 0, cq: 0, avg: 14000000, val: 0 }), '8.3 the next two patients cost 14,000,000 each, none more than any purchase', [moves(id), item(id)]);
    ok(v.buy === 52000000 && v.cogs - v.adj === 52000000 && v.close === 0 && v.diff === 0, '8.4 bought for 52,000,000, all used: consumption with its corrections is 52,000,000', v); }
  // ---- a unit that comes back onto a shortage of two covers one; the other stays short at the cost it is carried at
  { const id = await newItem('7.3'); await recv(id, 1, 10000000); const a = await surg('بیمار بیست', '7.3'); await surg('بیمار بیست‌ویک', '7.3'); await surg('بیمار بیست‌ودو', '7.3'); await recv(id, 1, 14000000); await surg('بیمار بیست‌وسه', '7.3');
    ok(J(item(id)) === J({ qty: -2, cq: 0, avg: 14000000, val: -28000000 }), '9.0 short by two at 14,000,000', [item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: a, by: 'مدیر' });
    ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 14000000, val: -14000000 }) && J(moves(id).slice(-2)) === J([['ret', 1, 10000000], ['adj', 0, 4000000]]), '9.1 one unit back at 10,000,000: short by one, still at 14,000,000', [item(id), moves(id)]);
    ok(J(await all(id)) === J([-14000000, -14000000, -14000000, -14000000, -14000000, true]), '9.2 all reports agree', await all(id)); }
  // ---- a later use by a patient who gave a unit back, after another row of the item: the average, not the old figure
  { const a = await newItem('7.4'), b = await newItem('7.5'); await recv(a, 2, 10000000); await recv(b, 2, 10000000); const p = await surg('بیمار بیست‌وچهار', '7.4'), g = saved(p), s2 = JSON.parse(JSON.stringify(g.sessions[0])); s2.imp.UR6.d = '7.5';
    await h.must('manager', 'surgFix', { id: p, n: 1, session: s2, actual: g.actual, prs: g.prs, cnt: g.cnt, at0: 1, by: 'مدیر', sendId: uuid() }); await recv(a, 2, 14000000);
    ok(J(item(a)) === J({ qty: 4, cq: 0, avg: 12000000, val: 48000000 }), '10.0 the size was changed (one unit back at 10,000,000), then two bought at 14,000,000: four units, 48,000,000', item(a));
    await h.must('staff', 'toSurgery', { id: p }); await h.must('surgery', 'surgSave', sess(p, 'بیمار بیست‌وچهار', '7.4', ['UR5']));
    ok(J(moves(a).pop()) === J(['use', -1, -12000000]) && J(item(a)) === J({ qty: 3, cq: 0, avg: 12000000, val: 36000000 }), '10.1 a second session of that patient takes the size at the average, 12,000,000', [item(a), moves(a)]);
    await surg('بیمار بیست‌وپنج', '7.4'); ok(J(moves(a).pop()) === J(['use', -1, -12000000]) && J(item(a)) === J({ qty: 2, cq: 0, avg: 12000000, val: 24000000 }), '10.2 and so does the next patient', [item(a), moves(a)]); }
  // ---- a file restored after a receipt at another price takes its unit at the average
  { const id = await newItem('7.6'); await recv(id, 2, 10000000); const p = await surg('بیمار بیست‌وشش', '7.6'); await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); await recv(id, 2, 14000000);
    await h.must('manager', 'm1Rep', { op: 'ptRest', tid: trash(p), by: 'مدیر' });
    ok(J(moves(id).pop()) === J(['use', -1, -12000000]) && J(item(id)) === J({ qty: 3, cq: 0, avg: 12000000, val: 36000000 }), '11.1 restored after two more were bought at 14,000,000: 12,000,000, three units at 36,000,000', [item(id), moves(id)]); }
  // ---- an edit that changes nothing, on an item short at another price: patient cost, stock and average stay, however often it is done
  { const id = await newItem('8.1'); await recv(id, 1, 10000000); const m0 = await mat(), a = await surg('بیمار سی', '8.1'); await surg('بیمار سی‌ویک', '8.1'); await recv(id, 1, 14000000); await surg('بیمار سی‌ودو', '8.1'); const i0 = J(item(id)), v0 = J((await rep('value', { f: { item: id } })).total);
    ok(i0 === J({ qty: -1, cq: 0, avg: 14000000, val: -14000000 }) && (await mat()) - m0 === 34000000, '12.0 short by one at 14,000,000, material cost 34,000,000', [item(id), (await mat()) - m0]);
    await resave(a); const V = async () => J((await rep('value', { f: { item: id } })).total);
    ok(J(item(id)) === i0 && (await mat()) - m0 === 34000000 && netOf(id, a) === -10000000 && await V() === v0, '12.1 the first patient saved again: his unit still costs 10,000,000, nothing moved', [item(id), moves(id), (await mat()) - m0]);
    await resave(a); ok(J(item(id)) === i0 && (await mat()) - m0 === 34000000 && netOf(id, a) === -10000000 && await V() === v0, '12.2 and once more', [item(id), moves(id), (await mat()) - m0]);
    ok(J(await all(id)) === J([-14000000, -14000000, -14000000, -14000000, -14000000, true]), '12.3 all reports agree', await all(id)); }
  // ---- the same on an item emptied since: the average stays, so the next patient beyond the stock costs today's price
  { const id = await newItem('8.2'); await recv(id, 1, 10000000); const a = await surg('بیمار سی‌وسه', '8.2'); await recv(id, 1, 14000000); await surg('بیمار سی‌وچهار', '8.2'); await resave(a);
    ok(J(item(id)) === J({ qty: 0, cq: 0, avg: 14000000, val: 0 }) && netOf(id, a) === -10000000, '13.1 empty, average still 14,000,000', [item(id), moves(id)]);
    await surg('بیمار سی‌وپنج', '8.2'); ok(J(moves(id).pop()) === J(['use', -1, -14000000]), '13.2 the next patient costs 14,000,000', moves(id)); }
  // ---- one of two units is taken again: as if only the other had come back onto the shortage
  { const id = await newItem('8.3'), b = await newItem('8.4'); await recv(id, 2, 10000000); await recv(b, 2, 10000000); const a = await surg('بیمار سی‌وشش', '8.3', ['UR6', 'UR5']); await surg('بیمار سی‌وهفت', '8.3'); await recv(id, 1, 14000000); await surg('بیمار سی‌وهشت', '8.3');
    ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 14000000, val: -14000000 }), '14.0 short by one at 14,000,000', [item(id), moves(id)]); await resave(a, s => { s.imp.UR5.d = '8.4' });
    ok(J(item(id)) === J({ qty: 0, cq: 0, avg: 14000000, val: 0 }) && netOf(id, a) === -10000000 && netOf(b, a) === -10000000, '14.1 one size changed: one unit covers the shortage, the other still costs 10,000,000', [item(id), item(b), moves(id)]); }
  // ---- a loan that comes back after its item was merged into the listed one («تطبیق با فهرست جراحی»)
  { await h.must('manager', 'settings', { settings: { catalog: [{ b: 'JL', sys: '', g: 'ko', d: ['4'], l: ['8'], h: [] }] } });
    const buy = async (b, n, price) => { await inv('invRecv', { r: { sup, day: h.today(), lines: [{ spec: { kind: 'fix', b, sys: '', d: '4', l: '8' }, n, price }] }, sendId: uuid() }); return h.sql(`select id from inv_items where b='${b}'`)[0].id };
    const lst = await buy('JL', 5, 14000000), old = await buy('JLold', 4, 8000000), l = await i3('loan', { item: old, n: 3, who: 'کلینیک دیگر' }); await inv('invCat', { op: 'map', item: old, b: 'JL', sys: '', d: '4', l: '8' }); await i3('loanret', { id: l.id, n: 1 });
    ok(J(moves(lst).pop()) === J(['in', 1, 8000000]), '15.1 one lent unit back at the 8,000,000 it left with', moves(lst)); await i3('loanret', { id: l.id });
    ok(J(item(lst)) === J({ qty: 9, cq: 0, avg: 11333333, val: 102000000 }) && J(await all(lst)) === J([102000000, 102000000, 102000000, 102000000, 102000000, true]), '15.2 all back: 9 units, 102,000,000 as bought', [item(lst), moves(lst), await all(lst)]); }
  // ---- consigned units received after the surgery stay the supplier's when the session is saved again, also after a correction by the manager
  { const A = (await inv('invSup', { s: { name: 'شرکت امانی' } })).id, id = await newItem('8.5'), b = await newItem('8.6'); await recv(id, 2, 14000000); await recv(b, 2, 10000000); const p = await surg('بیمار سی‌ونه', '8.5', ['UR6', 'UR5']);
    await i3('cin', { item: id, sup: A, n: 2, price: 9000000 }); const owed = async () => { const r = (await i3('consign')).rows.find(x => x.item === id); return [r.cq, r.owed, r.val] };
    await resave(p); ok(J(item(id)) === J({ qty: 2, cq: 2, avg: 14000000, val: 0 }) && J(await owed()) === J([2, 0, 0]) && netOf(id, p) === -28000000, '16.1 an edit that changes nothing: the patient keeps our two units, no debt to the supplier', [item(id), await owed(), moves(id)]);
    const g = saved(p), s2 = JSON.parse(JSON.stringify(g.sessions[0])); s2.imp.UR6.d = s2.imp.UR5.d = '8.6'; await h.must('manager', 'surgFix', { id: p, n: 1, session: s2, actual: g.actual, prs: g.prs, cnt: g.cnt, at0: 1, by: 'مدیر', sendId: uuid() });
    const i1 = J(item(id)); ok(i1 === J({ qty: 4, cq: 2, avg: 14000000, val: 28000000 }), '16.2 the manager changes both sizes: our two units are back', [item(id), moves(id)]);
    await resave(p); ok(J(item(id)) === i1 && J(await owed()) === J([2, 0, 0]) && netOf(id, p) === 0 && netOf(b, p) === -20000000, '16.3 the corrected session saved again: nothing moved, no debt, the patient holds only the other size', [item(id), await owed(), moves(id)]); }
  // ---- one own and one consigned unit used; the manager gives the consigned one back, then the session is saved again: the unit that came back last is the one taken again
  { const A = (await inv('invSup', { s: { name: 'شرکت امانی ۲' } })).id, id = await newItem('8.7'), b = await newItem('8.8'); await recv(id, 1, 14000000); await recv(b, 1, 10000000); await i3('cin', { item: id, sup: A, n: 1, price: 9000000 });
    const p = await surg('بیمار چهل', '8.7', ['UR6', 'UR5']), g = saved(p), s2 = JSON.parse(JSON.stringify(g.sessions[0])); s2.imp.UR6.d = '8.8'; await h.must('manager', 'surgFix', { id: p, n: 1, session: s2, actual: g.actual, prs: g.prs, cnt: g.cnt, at0: 1, by: 'مدیر', sendId: uuid() });
    const i1 = J(item(id)), owed = async () => { const r = (await i3('consign')).rows.find(x => x.item === id); return [r.cq, r.owed, r.val] }; ok(i1 === J({ qty: 1, cq: 1, avg: 14000000, val: 0 }) && netOf(id, p) === -14000000, '16.4 one size changed: the consigned unit is back, the patient holds our own', [item(id), moves(id)]);
    for (const k of [5, 6]) { await resave(p); ok(J(item(id)) === i1 && J(await owed()) === J([1, 0, 0]) && netOf(id, p) === -14000000, '16.' + k + ' saved again unchanged: he still holds our own unit at 14,000,000, no debt to the supplier', [item(id), await owed(), moves(id)]); } }
  { const n = h.sql(`select type, delta, note from inv_moves where wrec is null and note not like 'بازگردانی پرونده%'`); ok(!n.length, '17.1 every row of the store carries who recorded it (a restored file is not stamped, by design)', n.slice(0, 5)); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
