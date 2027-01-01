// exit-in-material-cost.test.mjs (server): what the storekeeper issues for a patient («خروج کالا») is a material cost of that patient in accounting too: «مالی», «هزینه در برابر درآمد» and the
// profit report read what the stock reports read. An entry taken back costs nothing, one for the clinic has no patient, and nothing of it is mixed with what a surgery session took.
// Run: node scripts/run-test.mjs tests/inventory/exit-in-material-cost/exit-in-material-cost.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, NAME = 'بیمار نمونه', BY = { by: 'انباردار' };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; Object.values(q.session.imp).forEach(m => { m.b = 'FixA'; m.sys = ''; m.d = '4'; m.l = '10' }); return q };
const move = b => h.must('inventory', 'invMove', { ...BY, sendId: uuid(), ...b }), recv = async (spec, n, price) => (await move({ type: 'in', spec, n, price })).id;
const read = async (from, to) => { const Q = { from, to }, m = await h.must('manager', 'm1Rep', Q), pl = await h.must('manager', 'mgrReport', { kind: 'pl', ...Q }), g = await h.must('manager', 'invReport', { kind: 'margin', ...Q }), f = await h.must('accountant', 'finProfit', Q);
  return { m, mat: m.mat.total, n: m.mat.n, pl: pl.rows.reduce((a, x) => a + (x.mat || 0), 0), margin: g.rows.reduce((a, x) => a + x.cost, 0), pf: f.rows } };
const sum = (R, want, n, t) => { ok(R.mat === want && R.pl === want && R.margin === want, t + ': «مالی», «هزینه در برابر درآمد» and the stock give ' + want, [R.mat, R.pl, R.margin]); ok(R.n === n && R.m.mat.rows.reduce((a, x) => a + x.n, 0) === n && R.m.mat.rows.reduce((a, x) => a + (x.cost || 0), 0) === want, t + ': the list adds up', [R.n, R.m.mat.rows]);
  ok(R.m.profit === R.m.rcv.total - R.m.docs.total - R.m.exp.total - want, t + ': the profit has it', R.m.profit) };
try {
  const d0 = h.today(), fix = await recv({ kind: 'fix', b: 'FixA', d: '4', l: '10' }, 20, 1000000), pow = await recv({ kind: 'other', name: 'پودر استخوان' }, 10, 5000000), cov = await recv({ kind: 'cover', b: 'FixA', sys: '', d: '4.5' }, 4, 300000), id = await mk(NAME);
  await h.must('surgery', 'surgSave', body(id, NAME)); let R = await read(d0, d0); sum(R, 2000000, 2, 'two fixtures'); const imp0 = R.pf.find(x => x.party === 'p:' + id)?.imp || 0;
  const a = await move({ type: 'out', plan: id, lines: [{ item: pow, n: 2 }] }); R = await read(d0, d0); sum(R, 12000000, 4, 'and two powders issued');
  ok(R.m.mat.rows.some(x => x.item === 'پودر استخوان' && x.n === 2 && x.cost === 10000000 && x.pat === NAME), 'the issue is a line of its own with the patient', R.m.mat.rows); ok(R.pf.find(x => x.party === 'p:' + id).imp === imp0 + 10000000, 'the profit report counts a consumable at what it cost the store', R.pf);
  await h.must('inventory', 'invFin', { op: 'costSave', rows: [{ k: 'cover:FixA', cost: 250000 }] }); const c = await move({ type: 'out', plan: id, lines: [{ item: cov, n: 1 }] }); R = await read(d0, d0); sum(R, 12300000, 5, 'a cover too');
  ok(R.pf.find(x => x.party === 'p:' + id).imp === imp0 + 10250000, 'the profit report keeps the cost typed in «بهای مواد» for an item that has one', R.pf); await move({ type: 'back', cid: c.cid });
  // a second entry of the same item at another price; the first is taken back two days later
  await recv({ kind: 'other', name: 'پودر استخوان' }, 8, 7000000); const b = await move({ type: 'out', plan: id, lines: [{ item: pow, n: 1 }] }); R = await read(d0, d0); sum(R, 18000000, 5, 'a second entry at the average of now');
  await move({ type: 'out', lines: [{ item: pow, n: 1 }] }); sum(await read(d0, d0), 18000000, 5, 'an issue for the clinic is not a patient\'s');
  // the session is corrected: no issue is touched
  { const q = body(id, NAME), k = Object.keys(q.session.imp).pop(); delete q.session.imp[k]; const r = await h.call('surgery', 'surgEdit', { ...q, n: 1 }); ok(r.ok, 'one implant less', r); R = await read(d0, d0); sum(R, 17000000, 4, 'one fixture less'); ok(R.m.mat.rows.filter(x => x.item === 'پودر استخوان').reduce((s, x) => s + x.n, 0) === 3, 'the powders stay', R.m.mat.rows) }
  const r = await h.must('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); R = await read(d0, d0); sum(R, 16000000, 3, 'the file deleted: the fixture is back, the issues stay'); ok(R.pf.some(x => x.party === 'p:' + id && x.name === NAME), 'with the name of the patient', R.pf); await h.must('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); sum(await read(d0, d0), 17000000, 4, 'restored');
  await move({ type: 'back', cid: b.cid }); sum(await read(d0, d0), 11000000, 3, 'the second entry taken back'); await h.travel(2); await move({ type: 'back', cid: a.cid }); R = await read(h.today(), h.today()); ok(R.n === -2 && R.mat < 0 && R.mat === R.pl, 'an entry taken back later lowers the day of its return', [R.n, R.mat, R.pl]);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
