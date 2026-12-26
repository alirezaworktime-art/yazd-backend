// each-unit-own-value.test.mjs (server): a fixture that comes back to the store is the very one that left, at its own value, also when the patient holds the same size at other costs.
// - a paper file: a corrected tooth or day takes the same fixture again (neither the patient's cost nor the stock moves); an implant taken off the file comes back at its own value;
// - two surgery sessions with the same size at two costs: a correction of one session or the removal of a duplicate one leaves the cost of the other alone;
// - a session whose second fixture a correction added later, at another cost: each tooth keeps its own, also when the session is saved again the same day;
// - a use recorded without a value (beyond the stock, before a shortage had a cost) covers the shortage when the file is deleted, the paid unit stands on the shelf at its price.
// - a paper file and the corrections of the manager: each row names its tooth, so a second removal or an undone correction returns the unit of that tooth;
// - the material list takes a unit that came back off the line of its own use.
// Run: node scripts/run-test.mjs tests/inventory/each-unit-own-value/each-unit-own-value.test.mjs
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
const mat = async () => (await h.must('manager', 'm1Rep', { from: h.today(), to: h.today() })).mat.total;
const all = async id => { const f = { f: { item: id } }, s = (await rep('stock', f)).rows[0], a = (await rep('asof', f)).rows[0], v = await rep('value', f), k = await rep('kardex', f), w = (await rep('flow', f)).rows[0]; return [s.val, a ? a.val : 0, v.total.close, k.close.v, w.cv, v.ok] };
const saved = p => JSON.parse(h.sql(`select surg from plans where id='${p}'`)[0].surg);
const netOf = (id, p) => h.sql(`select sum(val) v from inv_moves where item='${id}' and ref='${p}'`)[0].v; /* what the patient's units of an item cost */
let sup; const M = 1000000;
const second = async (p, name, d, teeth) => { const q = sess(p, name, d, teeth); q.session.n = 2; q.session.sid = uuid(); q.dupOk = 1; await h.must('staff', 'toSurgery', { id: p }); await h.must('surgery', 'surgSave', q) };
const fix = async (p, n, change) => { const g = saved(p), s = JSON.parse(JSON.stringify(g.sessions[n - 1])); change(s.imp); await h.must('manager', 'surgFix', { id: p, n, session: s, actual: g.actual, prs: g.prs, cnt: g.cnt, at0: 1, by: 'مدیر', sendId: uuid() }) };
const again = async (p, n, change) => { const g = saved(p), s = JSON.parse(JSON.stringify(g.sessions[n - 1])); if (change) change(s.imp); await h.must('surgery', 'surgEdit', { id: p, n, session: s, actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'دستیار', sendId: uuid() }) };
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const paper = async (pid, day, teeth) => (await h.must('staff', 'fxArc', { id: pid, by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name: 'بیمار کاغذی', phone: '09131112233', nid: '', age: '40', city: 'یزد', doc: 'دکتر نمونه', pfile: '', lines: [{ id: 'l1', k: 'imp', day, doc: 'دکتر نمونه', teeth: Object.keys(teeth), n: Object.keys(teeth).length, price: 0, sut: '', txt: '', note: '', fp: 0,
  imp: Object.fromEntries(Object.entries(teeth).map(([t, d]) => [t, { b: 'IZEN', d, l: '8' }])) }], pays: [], disc: {}, settled: false, rem: '' } })).id;
const matAll = async () => (await h.must('manager', 'm1Rep', { from: daysAgo(25), to: h.today() })).mat.total;
const st = (q, avg) => J({ qty: q, cq: 0, avg, val: Math.round(q * avg) });
try {
  sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  await h.must('manager', 'settings', { settings: { catalog: [{ b: 'IZEN', sys: '', g: 'ko', d: ['3', '3.5', '4', '5', '5.5', '6'], l: ['8'], h: [] }] } });
  // ---- paper file: tooth, then day corrected; then the implant is taken off the file
  { const id = await newItem('4'), m0 = await matAll(); await recv(id, 2, 10 * M); const p = await paper('', daysAgo(20), { UR6: '4' }); await recv(id, 2, 14 * M); const i0 = J(item(id));
    ok(i0 === J({ qty: 3, cq: 0, avg: 12666667, val: 38 * M }) && netOf(id, p) === -10 * M, '1.0 paper file with one fixture of 10,000,000, two more bought at 14,000,000', [item(id), moves(id)]);
    await paper(p, daysAgo(20), { UR5: '4' }); ok(J(item(id)) === i0 && netOf(id, p) === -10 * M && await matAll() - m0 === 10 * M, '1.1 only the tooth corrected: cost of the patient, stock and average stay', [item(id), moves(id)]);
    await paper(p, daysAgo(18), { UR5: '4' }); ok(J(item(id)) === i0 && netOf(id, p) === -10 * M && await matAll() - m0 === 10 * M, '1.2 only the day corrected: the same', [item(id), moves(id)]);
    ok(J(await all(id)) === J([38 * M, 38 * M, 38 * M, 38 * M, 38 * M, true]), '1.3 all reports close at 38,000,000', await all(id));
    const b = await newItem('5'); await recv(b, 1, 9 * M); await paper(p, daysAgo(18), { UR5: '5' });
    ok(J(item(id)) === st(4, 12 * M) && netOf(id, p) === 0 && netOf(b, p) === -9 * M, '1.4 another size: the first fixture is back at 10,000,000, four units worth 48,000,000 as bought', [item(id), moves(id), item(b)]); }
  // ---- paper file with four implants, only the day corrected
  { const id = await newItem('3'), T = { UR6: '3', UR5: '3', UL5: '3', UL6: '3' }; await recv(id, 4, 10 * M); const p = await paper('', daysAgo(20), T); await recv(id, 4, 14 * M); await paper(p, daysAgo(18), T);
    ok(J(item(id)) === st(4, 14 * M) && netOf(id, p) === -40 * M, '2.1 four implants, only the day corrected: the patient still costs 40,000,000, the four on the shelf 14,000,000 each', [item(id), moves(id)]); }
  // ---- paper file with two fixtures of one size at two costs: each tooth gives its own back
  { const id = await newItem('3.5'); await recv(id, 1, 10 * M); const p = await paper('', daysAgo(20), { UR6: '3.5' }); await recv(id, 2, 14 * M); await paper(p, daysAgo(20), { UR6: '3.5', UL6: '3.5' }); ok(netOf(id, p) === -24 * M, '3.0 UR6 cost 10,000,000, UL6 14,000,000', moves(id));
    await paper(p, daysAgo(20), { UL6: '3.5' }); ok(netOf(id, p) === -14 * M && J(item(id)) === st(2, 12 * M), '3.1 UR6 taken off: its 10,000,000 is back, UL6 still costs 14,000,000', [item(id), moves(id)]); }
  // ---- two sessions, the same size at 10,000,000 and 14,000,000, then two more at 8,000,000
  const two = async (name, d) => { const id = await newItem(d), oth = await newItem(d + '5'); await recv(id, 1, 10 * M); await recv(oth, 2, 9 * M); const p = await surg(name, d, ['UR6']); await recv(id, 2, 14 * M); await second(p, name, d, ['UR5']); return { id, p, oth: d + '5' } };
  { const { id, p, oth } = await two('بیمار یک', '6.1'); ok(netOf(id, p) === -24 * M && J(item(id)) === st(1, 14 * M), '4.0 session 1 holds a unit of 10,000,000, session 2 one of 14,000,000', [item(id), moves(id)]);
    await fix(p, 2, x => { x.UR5.d = oth }); ok(netOf(id, p) === -10 * M && J(item(id)) === st(2, 14 * M), '4.1 another size in session 2: 14,000,000 is back, session 1 still costs 10,000,000', [item(id), moves(id)]); }
  { const { id, p, oth } = await two('بیمار دو', '6.2'); await recv(id, 2, 8 * M); await fix(p, 1, x => { x.UR6.d = oth }); ok(netOf(id, p) === -14 * M && J(item(id)) === st(4, 10 * M), '4.2 another size in session 1: its 10,000,000 is back, session 2 still costs 14,000,000', [item(id), moves(id)]); }
  { const { id, p } = await two('بیمار سه', '6.3'); await recv(id, 2, 8 * M); const m0 = await mat(); await h.must('manager', 'surgDrop', { id: p, n: 2, why: 'تکراری ثبت شد', by: 'مدیر', sendId: uuid() });
    ok(netOf(id, p) === -10 * M && J(item(id)) === st(4, 11 * M) && m0 - await mat() === 14 * M, '4.3 session 2 was a duplicate and is removed: 14,000,000 is back, material cost falls by 14,000,000', [item(id), moves(id)]); }
  // ---- the second fixture of a session was added by a correction, at another cost
  { const id = await newItem('6.4'); await newItem('6.45'); await recv(id, 1, 10 * M); const p = await surg('بیمار چهار', '6.4', ['UR6']); await recv(id, 2, 14 * M); await fix(p, 1, x => { x.UR5 = JSON.parse(JSON.stringify(x.UR6)) }); const i0 = J(item(id)), m0 = moves(id).length;
    ok(netOf(id, p) === -24 * M && i0 === st(1, 14 * M), '5.0 UR6 at 10,000,000, UR5 added by the manager at 14,000,000', [item(id), moves(id)]);
    await again(p, 1); ok(netOf(id, p) === -24 * M && J(item(id)) === i0 && moves(id).length === m0 + 4, '5.1 the session saved again unchanged: nothing moved', [item(id), moves(id)]);
    await again(p, 1, x => { delete x.UR5 }); ok(netOf(id, p) === -10 * M && J(item(id)) === st(2, 14 * M), '5.2 UR5 taken off the same day: 14,000,000 is back, UR6 still costs 10,000,000', [item(id), moves(id)]); }
  { const id = await newItem('6.5'); await recv(id, 1, 10 * M); const p = await surg('بیمار پنج', '6.5', ['UR6']); await recv(id, 2, 14 * M); await fix(p, 1, x => { x.UR5 = JSON.parse(JSON.stringify(x.UR6)) }); await fix(p, 1, x => { delete x.UR6 });
    ok(netOf(id, p) === -14 * M && J(item(id)) === st(2, 12 * M), '5.3 UR6 taken off by the manager: its 10,000,000 is back, UR5 still costs 14,000,000', [item(id), moves(id)]); }
  // ---- recorded before a shortage had a cost: one bought, two used, the second without a value
  const old = async (name, d, dup) => { const id = await newItem(d); await recv(id, 1, 10 * M); const p = await surg(name, d, dup ? ['UR6'] : ['UR6', 'UR5']); if (dup) await second(p, name, d, ['UR6']); h.sql(`update inv_moves set val=0 where item='${id}' and ref='${p}' and rowid=(select max(rowid) from inv_moves where item='${id}' and ref='${p}')`); h.sql(`update inv_items set val=0 where id='${id}'`); return { id, p } };
  { const { id, p } = await old('بیمار شش', '6.6'); ok(J(item(id)) === J({ qty: -1, cq: 0, avg: 10 * M, val: 0 }) && netOf(id, p) === -10 * M, '6.0 one bought, two used, the second recorded without a value', [item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); ok(J(item(id)) === st(1, 10 * M) && netOf(id, p) === 0, '6.1 the file deleted: one unit on the shelf at the 10,000,000 it was bought for', [item(id), moves(id)]);
    ok(J(await all(id)) === J([10 * M, 10 * M, 10 * M, 10 * M, 10 * M, true]), '6.2 all reports close at 10,000,000', await all(id));
    const q = await surg('بیمار هفت', '6.6'); ok(netOf(id, q) === -10 * M, '6.3 the next patient costs 10,000,000', moves(id)); }
  { const { id, p } = await old('بیمار هشت', '6.7', 1); await h.must('manager', 'surgDrop', { id: p, n: 2, why: 'تکراری ثبت شد', by: 'مدیر', sendId: uuid() });
    ok(J(item(id)) === J({ qty: 0, cq: 0, avg: 10 * M, val: 0 }) && netOf(id, p) === -10 * M, '6.4 the second one was a duplicate session and is removed: the first still costs 10,000,000', [item(id), moves(id)]); }
  // ---- a session saved again after another tooth of the patient covered a shortage: nothing moves
  { const id = await newItem('6.8'), oth = await newItem('6.85'); await recv(oth, 3, 9 * M); await recv(id, 1, 8 * M); const p = await surg('بیمار نه', '6.8', ['UR6']); await recv(id, 2, 14 * M); await second(p, 'بیمار نه', '6.8', ['UR5', 'UL5']); await surg('بیمار ده', '6.8');
    ok(J(item(id)) === st(-1, 14 * M), '7.0 short by one at 14,000,000', [item(id), moves(id)]); await fix(p, 1, x => { x.UR6.d = '6.85' }); await fix(p, 2, x => { x.UR5.d = '6.85' }); const i0 = J(item(id));
    ok(i0 === st(1, 14 * M) && netOf(id, p) === -14 * M, '7.1 the 8,000,000 unit covered the shortage, the 14,000,000 one is on the shelf', [item(id), moves(id)]);
    await again(p, 2); ok(J(item(id)) === i0 && netOf(id, p) === -14 * M, '7.2 the session saved again: the unit on the shelf still costs 14,000,000', [item(id), moves(id)]); }
  // ---- two corrections gave one size to two teeth at two costs: each tooth gives its own back
  for (const [t, back, stays, d] of [['UR6', 14, 10, '7.1'], ['UR5', 10, 14, '7.2']]) { const id = await newItem(d), oth = d + '5'; await recv(await newItem(oth), 5, 9 * M); await recv(id, 1, 10 * M); const p = await surg('بیمار ' + d, oth, ['UR6', 'UR5']); await fix(p, 1, x => { x.UR5.d = d }); await recv(id, 1, 14 * M); await fix(p, 1, x => { x.UR6.d = d });
    ok(netOf(id, p) === -24 * M, '9.0 UR5 corrected at 10,000,000, UR6 at 14,000,000', moves(id)); await fix(p, 1, x => { x[t].d = oth }); ok(netOf(id, p) === -stays * M && J(item(id)) === st(1, back * M), `9.1 ${t} put back: its ${back},000,000 is back, the other tooth still costs ${stays},000,000`, [item(id), moves(id)]); }
  // ---- the same recorded before the rows of a correction named their tooth: the last one taken comes back
  { const id = await newItem('7.3'), oth = '7.35'; await recv(await newItem(oth), 5, 9 * M); await recv(id, 1, 10 * M); const p = await surg('بیمار دوازده', oth, ['UR6', 'UR5']); await fix(p, 1, x => { x.UR5.d = '7.3' }); await recv(id, 1, 14 * M); await fix(p, 1, x => { x.UR6.d = '7.3' });
    h.sql(`update inv_moves set note='اصلاح جلسه‌ی 1 جراحی توسط مدیر — مصرف اضافه' where item='${id}' and ref='${p}'`); await fix(p, 1, x => { x.UR6.d = oth }); ok(netOf(id, p) === -10 * M && J(item(id)) === st(1, 14 * M), '9.2 older rows: the last correction undone gives its 14,000,000 back', [item(id), moves(id)]); }
  // ---- paper file: two at one value, one taken off, another added at another cost, then the second one taken off
  { const id = await newItem('7.4'), T = (...t) => Object.fromEntries(t.map(x => [x, '7.4'])); await recv(id, 2, 10 * M); const p = await paper('', daysAgo(20), T('UR6', 'UR5')); await recv(id, 2, 14 * M); await paper(p, daysAgo(20), T('UR5')); ok(netOf(id, p) === -10 * M, '10.0 UR6 taken off: 10,000,000 back', moves(id));
    await recv(id, 1, 14 * M); await paper(p, daysAgo(20), T('UR5', 'UL6')); ok(netOf(id, p) === -23 * M, '10.1 UL6 added at 13,000,000', moves(id));
    await paper(p, daysAgo(20), T('UL6')); ok(netOf(id, p) === -13 * M && J(item(id)) === st(4, 12250000), '10.2 UR5 taken off: its 10,000,000 is back, UL6 still costs 13,000,000', [item(id), moves(id)]); }
  // ---- the material list pairs a unit that came back with its own use
  { const { id, p, oth } = await two('بیمار سیزده', '7.5'); await fix(p, 1, x => { x.UR6.d = oth }); const R = (await h.must('manager', 'm1Rep', { from: h.today(), to: h.today() })).mat.rows.filter(r => /^IZEN 7\.55?×8$/.test(r.item)).map(r => [r.item, r.n, r.cost]).sort();
    ok(J(R) === J([['IZEN 7.55×8', 1, 9 * M], ['IZEN 7.5×8', 1, 14 * M]].sort()), '11.1 session 1 corrected: one unit of 14,000,000 and one of 9,000,000 are listed, nothing else', R); }
  // ---- kardex: the unit cost and the value of a row agree
  { const id = await newItem('6.9'); await recv(id, 2, 10 * M); const p = await surg('بیمار یازده', '6.9'); await recv(id, 2, 14 * M); await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); const k = (await rep('kardex', { f: { item: id } })).rows.pop();
    ok(k.inq === 1 && k.val === 10 * M && k.cost === 10 * M, '8.1 kardex: the unit that came back, unit cost 10,000,000 and value 10,000,000', k); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
