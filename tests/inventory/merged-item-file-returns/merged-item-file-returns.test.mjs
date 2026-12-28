// merged-item-file-returns.test.mjs (server): after «تطبیق با فهرست جراحی» gave an item another name or merged it into the listed one, correcting or deleting a file that used the old name
// returns the fixture to the item that holds the stock now, once, never to the retired name; the reports still find the use and its give-back, and count both on the item that holds the stock.
// Run: node scripts/run-test.mjs tests/inventory/merged-item-file-returns/merged-item-file-returns.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 500) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name, b) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; Object.values(q.session.imp).forEach(m => { m.b = b; m.sys = ''; m.d = '4'; m.l = '10' }); return q };
const I = (a, b) => h.call('inventory', a, Object.assign({ by: 'انبار', sendId: uuid() }, b));
const row = b => h.sql(`select id, qty, cq, act, mto, k from inv_items where kind='fix' and b='${b}' and d='4' and l='10'`)[0] || {};
const total = () => h.sql(`select sum(qty) n from inv_items where kind='fix'`)[0].n, sums = () => h.sql(`select i.b, i.qty, (select sum(delta) from inv_moves m where m.item=i.id) s from inv_items i where i.kind='fix'`).filter(x => (x.s || 0) !== x.qty);
const sess = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg);
const fix = (id, session) => h.call('manager', 'surgFix', { id, n: 1, session, actual: sess(id).actual, by: 'مدیر', sendId: uuid() });
const recv = async (b, n) => (await I('invRecv', { r: { day: h.today(), lines: [{ spec: { kind: 'fix', b, d: '4', l: '10' }, n, price: 1000000 }] } })).id;
const map = (item, b) => I('invCat', { op: 'map', item, b, sys: '', d: '4', l: '10' });
const recon = async id => { const r = await h.call('manager', 'invReport', { kind: 'recon', from: h.today(), to: h.today() }); return r.rows.filter(x => x.ref === id).length };
/* what was used, per item that holds the stock, in every reader: the 30-day use of the store page, the purchase suggestion, the brand × size chart, the ABC list and the stock flow (whose closing count is the stock) */
const useByHolder = async (t, b, n) => { const H = row(b), at = { from: h.today(), to: h.today() }, rep = async (kind, p) => (await I('invReport', { kind, ...at, p })).rows.filter(x => x.item === H.id), old = h.sql('select id from inv_items where mto is not null').map(x => x.id);
  const g = await I('invGet', {}), u = Object.fromEntries(g.usage.map(x => [x.item, x.n])), s = (await rep('suggest', { cover: 365, n: 7 }))[0] || {}, c = (await I('inv3', { op: 'chart' })).rows.find(x => x.item === H.id) || {}, a = (await rep('abc'))[0] || { n: 0 }, all = (await I('invReport', { kind: 'flow', ...at })).rows, f = all.find(x => x.item === H.id) || {};
  ok(u[H.id] === n && g.usage.every(x => x.n >= 0 && !old.includes(x.item)), t + ': 30-day use ' + n + ', none negative or under a retired name', g.usage); ok((n ? s.used === n : !s.used) && c.used === n && a.n === n, 'the same in the suggestion, the chart and the ABC list', [s.used, c.used, a.n]);
  ok(f.useq === n && f.cq === H.qty && !f.apq && !f.amq && !all.some(x => old.includes(x.item)), 'and in the flow, which closes on the stock', [f, H.qty]) };
try {
  await h.must('manager', 'settings', { settings: { catalog: ['ListedA', 'ListedB', 'ListedC'].map(b => ({ b, sys: '', g: 'ko', d: ['4'], l: ['10'], h: [] })) } });
  // 1) merged into a listed item that has its own stock
  await recv('ListedA', 10); const oa = await recv('OldA', 10), P = {};
  for (const k of ['a1', 'a2', 'a3', 'a4']) { P[k] = await mk('بیمار ' + k); await h.must('surgery', 'surgSave', body(P[k], 'بیمار ' + k, 'OldA')); }
  ok(row('OldA').qty === 2, 'four files used eight of the old name', row('OldA'));
  let r = await map(oa, 'ListedA'); ok(r.ok && r.merged && row('ListedA').qty === 12 && row('OldA').qty === 0 && row('OldA').mto === row('ListedA').id, 'merged: the old name is retired and knows its holder', [r, row('OldA')]); await useByHolder('after the merge', 'ListedA', 8);
  let s = JSON.parse(JSON.stringify(sess(P.a1).sessions[0])); delete s.imp[Object.keys(s.imp)[0]]; r = await fix(P.a1, s); ok(r.ok && row('ListedA').qty === 13 && row('OldA').qty === 0 && row('OldA').act === 0, 'correction, one implant less: it comes back to the listed item, the old name stays retired', [r, row('ListedA'), row('OldA')]);
  s = JSON.parse(JSON.stringify(sess(P.a1).sessions[0])); Object.values(s.imp).forEach(m => { m.b = 'ListedA' }); r = await fix(P.a1, s); ok(r.ok && r.moved === 0 && row('ListedA').qty === 13, 'correction to the listed name: the same item, nothing moves', r);
  r = await h.call('surgery', 'surgEdit', { ...body(P.a2, 'بیمار a2', 'ListedA'), n: 1 }); ok(r.ok && row('ListedA').qty === 13 && row('OldA').qty === 0, 'same-day correction to the listed name: back and out on one item', [r, row('ListedA')]);
  ok(await recon(P.a1) === 0 && await recon(P.a2) === 0 && await recon(P.a3) === 0, 'surgery against store: no difference under either name');
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.a3, by: 'مدیر' }); ok(r.ok && row('ListedA').qty === 15 && row('OldA').qty === 0, 'full delete: two back to the listed item', row('ListedA')); const tid = r.trash; await useByHolder('after the full delete', 'ListedA', 5);
  { const m = await h.call('manager', 'm1Rep', { from: h.today(), to: h.today() }); ok(m.ok && !m.imp.rows.some(x => x.id === P.a3) && m.imp.rows.filter(x => x.id === P.a2).length === 2 && m.imp.rows.filter(x => x.id === P.a1).length === 1, '«ایمپلنت‌های مصرفی» nets the give-back of the old name', m.imp.rows.map(x => x.id));
    ok(!m.mat.rows.some(x => x.pat === 'بیمار a3'), 'the material cost list has nothing left of the deleted file', m.mat.rows.filter(x => x.pat === 'بیمار a3'));
    const u = await h.call('inventory', 'invReport', { kind: 'bypat', from: h.today(), to: h.today() }); ok(u.ok && !u.rows.some(x => x.ref === P.a3), 'the use per patient does not list the deleted file', u.rows.filter(x => x.ref === P.a3)) }
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid, by: 'مدیر' }); ok(r.ok && row('ListedA').qty === 13 && row('OldA').qty === 0, 'restored: taken from the listed item again', row('ListedA'));
  // stale pages
  r = await I('invMove', { type: 'in', item: oa, n: 2, price: 1000000 }); ok(r.ok && r.id === row('ListedA').id && row('ListedA').qty === 15 && row('OldA').act === 0, 'a receipt from an open page of the old item lands on the listed one', r);
  r = await I('invMove', { type: 'adj', item: oa, n: 0 }); ok(!r.ok && /یکی شده/.test(r.error), 'a count of the old item is refused', r); r = await I('invCount', { c: { lines: [{ item: oa, n: 0 }] } }); ok(!r.ok && /یکی شده/.test(r.error), 'also in a stock count', r);
  r = await I('invItem', { id: oa, min: 1 }); ok(!r.ok && row('OldA').act === 0, 'and editing it cannot bring it back', r);
  await I('invMove', { type: 'out', item: row('ListedA').id, n: 2 });
  // merged again: ListedA is not listed any more and goes into ListedC
  r = await map(row('ListedA').id, 'ListedC'); ok(r.ok && !r.merged && row('ListedC').qty === 13, 'renamed: the item takes the new name with its stock', r); const c1 = row('ListedC').id;
  ok(row('ListedA').qty === 0 && row('ListedA').act === 0 && row('ListedA').mto === c1 && row('OldA').mto === c1, 'both earlier names point straight to it', [row('ListedA'), row('OldA')]);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.a4, by: 'مدیر' }); ok(r.ok && row('ListedC').qty === 15 && row('OldA').qty === 0 && row('ListedA').qty === 0, 'a file of the first name returns to the last one', row('ListedC'));
  s = JSON.parse(JSON.stringify(sess(P.a2).sessions[0])); delete s.imp[Object.keys(s.imp)[0]]; r = await fix(P.a2, s); ok(r.ok && row('ListedC').qty === 16, 'a file of the middle name too', r);
  // and back to an earlier name
  r = await map(c1, 'ListedA'); ok(r.ok && row('ListedA').qty === 16 && row('ListedA').act === 1 && !row('ListedA').mto && row('ListedC').mto === row('ListedA').id && row('OldA').mto === row('ListedA').id && row('ListedC').qty === 0, 'mapped back: the retired name is taken up again, the others follow it', [r, row('ListedA'), row('ListedC')]);
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.a2, by: 'مدیر' }); ok(r.ok && row('ListedA').qty === 17, 'the file returns there', row('ListedA'));
  // 2) only a rename, file recorded before
  const ob = await recv('OldB', 5); P.b = await mk('بیمار ب'); await h.must('surgery', 'surgSave', body(P.b, 'بیمار ب', 'OldB')); r = await map(ob, 'ListedB'); ok(r.ok && row('ListedB').id === ob && row('ListedB').qty === 3, 'renamed', r);
  s = JSON.parse(JSON.stringify(sess(P.b).sessions[0])); r = await fix(P.b, s); ok(r.ok && r.moved === 0 && row('ListedB').qty === 3 && row('OldB').qty === 0, 'correction with the old name written in it: nothing moves, no new item of the old name', [r, row('OldB')]); ok(await recon(P.b) === 0, 'surgery against store: no difference');
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.b, by: 'مدیر' }); ok(r.ok && row('ListedB').qty === 5 && row('OldB').qty === 0, 'full delete returns to the renamed item', row('ListedB'));
  P.n = await mk('بیمار نو'); await h.must('surgery', 'surgSave', body(P.n, 'بیمار نو', 'OldB')); ok(row('ListedB').qty === 3 && row('OldB').qty === 0, 'a new session typed with the old name takes from the renamed item', row('ListedB'));
  // 3) consigned units of the old name
  const sup = (await I('invSup', { s: { name: 'تأمین الف' } })).id; await I('invMove', { type: 'in', spec: { kind: 'fix', b: 'OldA', d: '4', l: '10' }, n: 1, price: 1000000 });
  await h.must('manager', 'settings', { settings: { catalog: ['ListedD'].map(b => ({ b, sys: '', g: 'ko', d: ['4'], l: ['10'], h: [] })) } }); const od = await recv('OldD', 0 + 1); await I('invMove', { type: 'out', item: od, n: 1 }); await I('inv3', { op: 'cin', item: od, sup, n: 5, price: 900000 });
  P.d = await mk('بیمار امانی'); await h.must('surgery', 'surgSave', body(P.d, 'بیمار امانی', 'OldD')); ok(row('OldD').cq === 3, 'two consigned units used', row('OldD')); r = await map(od, 'ListedD'); r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: P.d, by: 'مدیر' }); ok(r.ok && row('ListedD').qty === 5 && row('ListedD').cq === 5, 'they come back as consigned units', row('ListedD'));
  ok(!sums().length, 'the quantity of every item is the sum of its moves', sums()); ok(total() === h.sql(`select sum(m.delta) n from inv_moves m join inv_items i on i.id=m.item where i.kind='fix'`)[0].n, 'and so is the whole store');
  r = await I('invCat', { op: 'list' }); ok(r.ok && ![...r.orphans, ...r.out, ...r.neg].some(x => /^Old/.test(x.b)), 'retired names are not offered for matching again', r.orphans);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
