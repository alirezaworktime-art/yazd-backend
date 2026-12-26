// shortage-without-value.test.mjs (server): fixtures used beyond the stock before a shortage had a cost (their rows hold no value; a row of several units holds only the value of those that were there).
// - a unit that comes back while the item is still short of them covers one: the box the books had is the one still used, so its cost stays in the material cost, whichever tooth, session or patient gives back;
// - the whole file deleted: the paid unit stands on the shelf at its price, also from one row of several units;
// - a shortage at a cost is covered first; what covers it returns its own value.
// Run: node scripts/run-test.mjs tests/inventory/shortage-without-value/shortage-without-value.test.mjs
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
const st = (q, avg) => J({ qty: q, cq: 0, avg, val: Math.round(q * avg) });
/* rows as they were recorded before the rule: the last n units of a patient on the item have no value and neither has the shortage */
const noValue = (id, p, n = 1) => { h.sql(`update inv_moves set val=0 where item='${id}' and ref='${p}' and rowid in (select rowid from inv_moves where item='${id}' and ref='${p}' order by at desc, rowid desc limit ${n})`); h.sql(`update inv_items set val=0 where id='${id}'`) };
const old = async (name, d) => { const id = await newItem(d), oth = d + '5'; await recv(await newItem(oth), 5, 9 * M); await recv(id, 1, 10 * M); const p = await surg(name, d, ['UR6', 'UR5']); noValue(id, p); return { id, p, oth } };
/* the same as one row of two units, as one correction of two teeth wrote it: the value of the one box that was there */
const oneRow = async (name, d) => { const r = await old(name, d), w = `item='${r.id}' and ref='${r.p}'`; h.sql(`delete from inv_moves where ${w} and val=0`); h.sql(`update inv_moves set delta=-2, qty=-1, note='اصلاح جلسه‌ی 1 جراحی توسط مدیر — مصرف اضافه' where ${w}`); return r };
const zero = J({ qty: 0, cq: 0, avg: 10 * M, val: 0 }), short = J({ qty: -1, cq: 0, avg: 10 * M, val: 0 });
const lines = async (id, d) => (await h.must('manager', 'm1Rep', { from: h.today(), to: h.today() })).mat.rows.filter(r => r.item === 'IZEN ' + d + '×8').map(r => [r.n, r.cost]);
try {
  sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  await h.must('manager', 'settings', { settings: { catalog: [{ b: 'IZEN', sys: '', g: 'ko', d: ['4', '5'], l: ['8'], h: [] }] } });
  // ---- one bought at 10,000,000, two used, two rows: the tooth whose row holds the value gets another size
  { const { id, p, oth } = await old('بیمار یک', '4.1'), m0 = await mat(); ok(J(item(id)) === short && netOf(id, p) === -10 * M, '1.0 one bought, two used, the second without a value', [item(id), moves(id)]);
    await fix(p, 1, x => { x.UR6.d = oth }); ok(J(item(id)) === zero && netOf(id, p) === -10 * M && await mat() - m0 === 9 * M, '1.1 manager: the one fixture still used costs 10,000,000', [item(id), moves(id)]);
    ok(J(await lines(id, '4.1')) === J([[1, 10 * M]]), '1.2 material list: one unit, 10,000,000', await lines(id, '4.1'));
    await fix(p, 1, x => { x.UR5.d = oth }); ok(J(item(id)) === st(1, 10 * M) && netOf(id, p) === 0, '1.3 then the other tooth too: the box is on the shelf at 10,000,000, the patient holds no cost', [item(id), moves(id)]); }
  { const { id, p, oth } = await old('بیمار دو', '4.2'); await again(p, 1, x => { x.UR6.d = oth }); ok(J(item(id)) === zero && netOf(id, p) === -10 * M, '1.4 same-day edit: the same', [item(id), moves(id)]); }
  { const { id, p, oth } = await old('بیمار سه', '4.3'); await again(p, 1, x => { x.UR6.d = oth; x.UR5.d = oth }); ok(J(item(id)) === st(1, 10 * M) && netOf(id, p) === 0, '1.5 same-day edit of both teeth: the box is back at 10,000,000', [item(id), moves(id)]); }
  { const { id, p } = await old('بیمار چهار', '4.4'), n = moves(id).length; await again(p, 1); ok(J(item(id)) === short && netOf(id, p) === -10 * M && moves(id).length === n + 4, '1.6 saved again unchanged: nothing moved', [item(id), moves(id)]); }
  // ---- the same as one row of two units
  { const { id, p, oth } = await oneRow('بیمار پنج', '4.5'); ok(J(item(id)) === short && netOf(id, p) === -10 * M, '2.0 one row of two units with the value of one box', [item(id), moves(id)]);
    await fix(p, 1, x => { x.UR5.d = oth }); ok(J(item(id)) === zero && netOf(id, p) === -10 * M, '2.1 manager: the one fixture still used costs 10,000,000', [item(id), moves(id)]); }
  { const { id, p, oth } = await oneRow('بیمار شش', '4.6'); await again(p, 1, x => { x.UR5.d = oth }); ok(J(item(id)) === zero && netOf(id, p) === -10 * M, '2.2 same-day edit: the same', [item(id), moves(id)]); }
  { const { id, p } = await oneRow('بیمار هفت', '4.7'); await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); ok(J(item(id)) === st(1, 10 * M) && netOf(id, p) === 0, '2.3 the file deleted: one unit on the shelf at the 10,000,000 it was bought for', [item(id), moves(id)]);
    ok(J(await all(id)) === J([10 * M, 10 * M, 10 * M, 10 * M, 10 * M, true]), '2.4 all reports close at 10,000,000', await all(id)); }
  // ---- two sessions, two patients
  { const id = await newItem('5.1'), oth = '5.15'; await recv(await newItem(oth), 5, 9 * M); await recv(id, 1, 10 * M); const p = await surg('بیمار هشت', '5.1'); await second(p, 'بیمار هشت', '5.1', ['UR5']); noValue(id, p);
    await fix(p, 1, x => { x.UR6.d = oth }); ok(J(item(id)) === zero && netOf(id, p) === -10 * M, '3.1 session 1 corrected: the fixture of session 2 costs 10,000,000', [item(id), moves(id)]); }
  { const id = await newItem('5.2'); await recv(id, 1, 10 * M); const m0 = await mat(), p = await surg('بیمار نه', '5.2'), q = await surg('بیمار ده', '5.2'); noValue(id, q);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' }); ok(J(item(id)) === zero && await mat() - m0 === 10 * M, '3.2 two patients, the first file deleted: one box bought, one fixture used, material cost 10,000,000', [item(id), moves(id), await mat() - m0]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: q, by: 'مدیر' }); ok(J(item(id)) === st(1, 10 * M) && await mat() === m0, '3.3 the second one deleted too: the box is on the shelf, material cost 0', [item(id), moves(id), await mat() - m0]); }
  // ---- a use since, at a cost, onto the same shortage
  { const id = await newItem('5.3'); await recv(id, 1, 10 * M); const p = await surg('بیمار یازده', '5.3', ['UR6', 'UR5']); noValue(id, p); const q = await surg('بیمار دوازده', '5.3');
    ok(J(item(id)) === J({ qty: -2, cq: 0, avg: 10 * M, val: -10 * M }), '4.0 two short, one of them at a cost', [item(id), moves(id)]);
    await h.must('manager', 'm1Rep', { op: 'ptDel', id: q, by: 'مدیر' }); ok(J(item(id)) === short && netOf(id, q) === 0 && netOf(id, p) === -10 * M, '4.1 the last file deleted: as before it', [item(id), moves(id)]); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
