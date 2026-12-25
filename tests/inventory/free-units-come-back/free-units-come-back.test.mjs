// free-units-come-back.test.mjs (server): fixtures received free of charge (a receipt at price 0) are worth 0 wherever they come back to.
// - a deleted file, a correction of the manager and a returned loan put them on an empty shelf at 0, whatever the item cost last; the next patient carries 0 for them and the empty shelf is worth 0;
// - a restored file takes them again and the item keeps its last average; the same day edit moves nothing;
// - on a shortage they cover it at 0, as a receipt at price 0 does, and what is left on the shelf is worth 0;
// - next to a paid unit they lower the average, the paid value stays.
// - a brand merge that brings free units onto a shortage of the listed item covers it the same way.
// Run: node scripts/run-test.mjs tests/inventory/free-units-come-back/free-units-come-back.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1000000, inv = (a, b) => h.must('inventory', a, { by: 'انبار', ...b }), i3 = (op, b = {}) => inv('inv3', { op, sendId: uuid(), ...b });
const item = id => { const i = h.sql(`select qty, avg, coalesce(val,0) val from inv_items where id='${id}'`)[0]; return [i.qty, i.avg === null ? null : Math.round(i.avg), i.val] };
const moves = id => h.sql(`select type, delta, val from inv_moves where item='${id}' order by at, rowid`).map(m => [m.type, m.delta, m.val]);
const cost = (id, p) => h.sql(`select coalesce(-sum(val),0) v from inv_moves where item='${id}' and ref='${p}'`)[0].v; /* what the patient's units of the item cost */
const rep = (kind, o = {}) => h.must('manager', 'invReport', { kind, from: h.today(), to: h.today(), ...o });
const all = async id => { const f = { f: { item: id } }, s = (await rep('stock', f)).rows[0], a = (await rep('asof', f)).rows[0], v = await rep('value', f), k = await rep('kardex', f); return [s ? s.val : 0, a ? a.val : 0, v.total.close, k.close.v, v.ok] };
const newItem = async d => { const id = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZEN', sys: '', d, l: '8' }, n: 1, sendId: uuid() })).id; await inv('invMove', { type: 'adj', item: id, n: 0, sendId: uuid() }); return id };
const recv = (id, n, price) => inv('invMove', { type: 'in', item: id, n, price, sup, day: h.today(), sendId: uuid() }); /* the sheet of the item, a typed 0 included */
const surg = async (name, d, teeth = ['UR6']) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60 * M, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); q.finish = false; q.session.last = 0; q.last = 0;
  q.session.imp = {}; teeth.forEach(t => { q.session.imp[t] = { b: 'IZEN', sys: '', g: 'ko', d, l: '8', ht: '', hs: '', rs: 'new' } }); for (const x of Object.values(q.session.s || {})) if (x && Array.isArray(x.sel)) x.sel = x.sel.filter(k => teeth.includes(k));
  await h.must('surgery', 'surgSave', q); return id };
const change = async (p, role, f) => { const g = JSON.parse(h.sql(`select surg from plans where id='${p}'`)[0].surg), s = JSON.parse(JSON.stringify(g.sessions[0])); if (f) f(s.imp);
  await h.must(role, role === 'manager' ? 'surgFix' : 'surgEdit', { id: p, n: 1, session: s, actual: g.actual, planned: g.planned, prs: g.prs, cnt: g.cnt, by: 'همکار', sendId: uuid() }) };
const drop = p => h.must('manager', 'm1Rep', { op: 'ptDel', id: p, by: 'مدیر' });
let sup;
// two free boxes used on one patient, then one box of 10,000,000 used on another: the shelf is empty, the average 10,000,000
const given = async d => { const id = await newItem(d); await recv(id, 2, 0); const a = await surg('الف ' + d, d, ['UR6', 'UR5']); await recv(id, 1, 10 * M); const b = await surg('ب ' + d, d); return { id, a, b } };
try {
  sup = (await inv('invSup', { s: { name: 'تأمین‌کننده الف' } })).id;
  await h.must('manager', 'settings', { settings: { catalog: [{ b: 'IZEN', sys: '', g: 'ko', d: ['4', '4.1', '4.2', '4.3', '4.4', '4.5', '4.6', '9'], l: ['8'], h: [] }] } }); await recv(await newItem('9'), 20, 9 * M);
  // ---- the file is deleted
  { const { id, a, b } = await given('4'); ok(cost(id, a) === 0 && cost(id, b) === 10 * M && J(item(id)) === J([0, 10 * M, 0]), '1.0 the free boxes cost 0, the other 10,000,000', [item(id), moves(id)]);
    await drop(a); ok(J(item(id)) === J([2, 0, 0]) && cost(id, a) === 0, '1.1 file deleted: two units on the shelf worth 0', [item(id), moves(id)]);
    const c = await surg('ج', '4', ['UR6', 'UR5']); ok(J(item(id)) === J([0, 0, 0]) && cost(id, c) === 0, '1.2 the next patient gets both and carries 0, the empty shelf is worth 0', [item(id), moves(id)]);
    await change(c, 'surgery'); ok(J(item(id)) === J([0, 0, 0]) && cost(id, c) === 0, '1.3 the session saved again the same day: nothing moves', [item(id), moves(id)]);
    await recv(id, 2, 10 * M); ok(J(item(id)) === J([2, 10 * M, 20 * M]) && J(await all(id)) === J([20 * M, 20 * M, 20 * M, 20 * M, true]), '1.4 two more at 10,000,000: the stock is worth 20,000,000 in every report', [item(id), await all(id)]); }
  // ---- the deleted file is restored before anything else moved
  { const { id, a } = await given('4.1'); await drop(a); const t = (await h.must('manager', 'm1Rep', { op: 'ptTrash' })).items.find(x => x.plan === a);
    await h.must('manager', 'm1Rep', { op: 'ptRest', tid: t.id, by: 'مدیر' }); ok(J(item(id)) === J([0, 10 * M, 0]) && cost(id, a) === 0, '2.1 file restored: the shelf and the average are as before the deletion', [item(id), moves(id)]); }
  // ---- the manager corrects both to another size
  { const { id, a } = await given('4.2'); await change(a, 'manager', x => { x.UR6.d = '9'; x.UR5.d = '9' }); ok(J(item(id)) === J([2, 0, 0]) && cost(id, a) === 0, '3.1 corrected to another size: two units worth 0 are back', [item(id), moves(id)]);
    const c = await surg('د', '4.2', ['UR6', 'UR5']); ok(J(item(id)) === J([0, 0, 0]) && cost(id, c) === 0 && J(await all(id)) === J([0, 0, 0, 0, true]), '3.2 used again: nothing left in any report', [item(id), moves(id), await all(id)]); }
  // ---- lent and returned
  { const id = await newItem('4.3'); await recv(id, 2, 0); const l = await i3('loan', { item: id, n: 2, who: 'کلینیک دیگر' }); await recv(id, 1, 10 * M); await surg('ه', '4.3'); await i3('loanret', { id: l.id });
    ok(J(item(id)) === J([2, 0, 0]), '4.1 the loan is back: two units worth 0', [item(id), moves(id)]); const c = await surg('و', '4.3'); ok(J(item(id)) === J([1, 0, 0]) && cost(id, c) === 0, '4.2 one used: the other is still worth 0', [item(id), moves(id)]);
    await recv(id, 2, 12 * M); ok(J(item(id)) === J([3, 8 * M, 24 * M]), '4.3 two at 12,000,000 join it: three units worth the 24,000,000 paid', item(id)); }
  // ---- on a shortage
  { const id = await newItem('4.4'); await recv(id, 2, 0); const a = await surg('ز', '4.4', ['UR6', 'UR5']); await recv(id, 1, 10 * M); await surg('ح', '4.4', ['UR6', 'UR5']); ok(J(item(id)) === J([-1, 10 * M, -10 * M]), '5.0 short by one at 10,000,000', item(id));
    await drop(a); ok(J(item(id)) === J([1, 0, 0]) && J(await all(id)) === J([0, 0, 0, 0, true]), '5.1 one free unit covers the shortage, the other stands on the shelf at 0', [item(id), moves(id), await all(id)]); }
  // ---- next to a paid unit
  { const id = await newItem('4.5'); await recv(id, 1, 0); const a = await surg('ط', '4.5'); await recv(id, 1, 10 * M); await drop(a); ok(J(item(id)) === J([2, 5 * M, 10 * M]), '6.1 next to a unit of 10,000,000: the two are worth 10,000,000', [item(id), moves(id)]); }
  // ---- «تطبیق با فهرست جراحی»: free units of an old item come over to a listed item that is short
  { const lst = await newItem('4.6'); await recv(lst, 1, 10 * M); await surg('ی', '4.6', ['UR6', 'UR5']); const old = (await inv('invMove', { type: 'in', spec: { kind: 'fix', b: 'IZENold', sys: '', d: '4.6', l: '8' }, n: 2, price: 0, sup, day: h.today(), sendId: uuid() })).id;
    ok(J(item(lst)) === J([-1, 10 * M, -10 * M]) && J(item(old)) === J([2, 0, 0]), '7.0 the listed item is short by one at 10,000,000, the old one holds two free units', [item(lst), item(old)]);
    await inv('invCat', { op: 'map', item: old, b: 'IZEN', sys: '', d: '4.6', l: '8' }); ok(J(item(lst)) === J([1, 0, 0]) && J(await all(lst)) === J([0, 0, 0, 0, true]), '7.1 one covers the shortage, the other stands on the shelf at 0', [item(lst), moves(lst), await all(lst)]); }
} catch (e) { console.log('FAIL exception', e.stack); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
