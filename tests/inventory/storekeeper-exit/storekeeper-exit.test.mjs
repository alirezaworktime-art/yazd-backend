// storekeeper-exit.test.mjs (server): «خروج کالا» — the storekeeper takes everything except fixtures out by hand, several items in one entry, for a patient or for the clinic; it is counted as use,
// a repeated send records once, a wrong entry comes back once, and nothing of it is mixed with what a surgery session took.
// Run: node scripts/run-test.mjs tests/inventory/storekeeper-exit/storekeeper-exit.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
const body = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; Object.values(q.session.imp).forEach(m => { m.b = 'FixA'; m.sys = ''; m.d = '4'; m.l = '10' }); return q };
const move = (b, role = 'inventory') => h.call(role, 'invMove', Object.assign({ by: 'انباردار', sendId: uuid() }, b));
const recv = async (spec, n, price) => (await h.must('inventory', 'invMove', { type: 'in', spec, n, price, by: 'انباردار', sendId: uuid() })).id;
const it = id => h.sql(`select qty, coalesce(cq,0) cq, coalesce(val,0) val, avg from inv_items where id='${id}'`)[0], q = id => it(id).qty;
const outs = () => h.sql(`select count(*) n from inv_moves where type='out'`)[0].n, rep = (kind, x) => h.call('inventory', 'invReport', Object.assign({ kind, from: h.today(), to: h.today() }, x)), used = async id => ((await h.call('inventory', 'invGet', {})).usage.find(x => x.item === id) || {}).n;
try {
  const fix = await recv({ kind: 'fix', b: 'FixA', d: '4', l: '10' }, 20, 1000), pow = await recv({ kind: 'other', name: 'پودر استخوان' }, 10, 500), thr = await recv({ kind: 'other', name: 'نخ بخیه' }, 10, 30), heal = await recv({ kind: 'heal', b: 'FixA', sys: '', d: '5', l: '4' }, 6, 200);
  const cov = await recv({ kind: 'cover', b: 'FixA', sys: '', d: '4.5' }, 4, 100), id = await mk('بیمار نمونه');
  await h.must('surgery', 'surgSave', body(id, 'بیمار نمونه')); ok(q(fix) === 18 && q(cov) === 4 && q(heal) === 6, 'the session took its two fixtures only', [q(fix), q(cov), q(heal)]);
  // several items, one entry, a patient; the same request twice
  const E = { type: 'out', lines: [{ item: pow, n: 2 }, { item: heal, n: '۳' }, { spec: { kind: 'cover', b: 'FixA', sys: '', d: '4.5' }, n: 1 }, { item: pow, n: 1 }], plan: id, refName: 'نام دیگر', note: 'جراحی امروز', sendId: uuid() };
  let r = await move(E), r2 = await move(E); ok(r.ok && r.n === 3 && r2.ok && r2.cid === r.cid && outs() === 3, 'one entry of three items; the repeated send records nothing', [r, r2, outs()]);
  ok(q(pow) === 7 && q(heal) === 3 && q(cov) === 3, 'the counts went down once, a sized healing too', [q(pow), q(heal), q(cov)]); const cid = r.cid;
  let M = h.sql(`select ref, refName, note, by, cid from inv_moves where cid='${cid}'`); ok(M.length === 3 && M.every(m => m.ref === id && m.refName === 'بیمار نمونه' && m.note === 'جراحی امروز' && m.by === 'انباردار'), 'the rows carry the file, its own name, the note and who did it', M);
  const g = await h.call('inventory', 'invGet', {}); ok(g.moves.filter(m => m.cid === cid).length === 3, 'the move list knows the rows of one entry');
  ok(await used(pow) === 3 && await used(heal) === 3, 'it counts in the use of 30 days', [await used(pow), await used(heal)]);
  // reports
  r = await rep('bypat'); const mine = r.rows.filter(x => x.ref === id && x.out); ok(r.ok && mine.length === 3 && mine.find(x => x.item === pow).n === 3 && mine.find(x => x.item === pow).val === 1500 && mine.every(x => x.doc === 'انباردار'), 'use per patient: his three items, by the storekeeper', mine);
  ok(r.rows.filter(x => x.ref === id && !x.out).length === 2, 'beside the two fixtures of the session', r.rows.length);
  r = await rep('margin'); let x = r.rows.find(y => y.ref === id); ok(x && x.cost === 2000 + 1500 + 600 + 100 && x.fix === 2 && x.doc && x.doc !== 'انباردار', 'the material cost of the patient holds them, the doctor stays the surgeon', x);
  r = await rep('flow'); x = r.rows.find(y => y.item === pow); ok(x && x.outq === 3 && x.useq === 0 && x.cq === 7, 'stock flow: three issued', x);
  r = await rep('recon'); ok(r.ok && !r.rows.some(y => y.ref === id), 'surgery against store: no difference because of it', r.rows);
  // above the stock, for the clinic, refused lines
  r = await move({ type: 'out', lines: [{ item: thr, n: 12 }] }); ok(r.ok && q(thr) === -2, 'more than the stock is allowed', [r, q(thr)]); const cid2 = r.cid;
  r = await rep('bypat'); ok(!r.rows.some(y => y.item === thr), 'an issue without a patient is not in the list per patient'); ok(await used(thr) === 12, 'but in the use of 30 days', await used(thr));
  const n0 = outs(), before = h.sql('select id, qty from inv_items order by id');
  for (const [L, t, extra] of [[[{ item: thr, n: 1 }, { item: fix, n: 1 }], 'a fixture'], [[{ spec: { kind: 'fix', b: 'FixA', d: '4', l: '10' }, n: 1 }], 'a fixture by size'], [[{ item: thr, n: 1 }, { item: 'nope', n: 1 }], 'an unknown item'], [[{ spec: { kind: 'other', name: 'قلم ناشناخته' }, n: 1 }], 'an unknown name'], [[{ item: thr, n: 0 }], 'a zero count'], [[], 'no line'], [[{ item: thr, n: 1 }], 'an unknown file', { plan: 'nope' }]]) {
    r = await move({ type: 'out', lines: L, ...extra }); ok(!r.ok && r.error, t + ' is refused', r) }
  ok(outs() === n0 && J(before, 9e9) === J(h.sql('select id, qty from inv_items order by id'), 9e9), 'and nothing of a refused entry is written');
  for (const role of ['staff', 'surgery', 'doctor', 'consultant']) { r = await move({ type: 'out', lines: [{ item: thr, n: 1 }] }, role); ok(!r.ok, role + ' cannot issue', r); r = await move({ type: 'back', cid }, role); ok(!r.ok, role + ' cannot take back', r) }
  // the session of the patient is corrected: the issue stays as it is
  r = await h.call('surgery', 'surgEdit', { ...body(id, 'بیمار نمونه'), n: 1 }); ok(r.ok && q(fix) === 18 && q(pow) === 7 && q(heal) === 3 && q(cov) === 3, 'same-day correction: fixtures back and out, the issue untouched', [r, q(fix), q(pow), q(heal), q(cov)]);
  // back, once
  r = await Promise.all([move({ type: 'back', cid }), move({ type: 'back', cid })]); ok(r.filter(y => y.ok).length === 1 && r.some(y => /قبلاً برگشت/.test(y.error || '')), 'two take-backs at once: one is done', r);
  ok(q(pow) === 10 && q(heal) === 6 && q(cov) === 4, 'everything of the entry is back', [q(pow), q(heal), q(cov)]); ok(it(pow).val === 5000 && it(pow).avg === 500, 'with its value', it(pow));
  r = await move({ type: 'back', cid }); ok(!r.ok && /قبلاً برگشت/.test(r.error), 'a later one is refused', r); r = await move({ type: 'back', cid: 'nope' }); ok(!r.ok, 'an unknown entry too', r);
  M = h.sql(`select delta, note from inv_moves where cid='${cid}'`); ok(M.length === 6 && M.filter(m => m.delta > 0 && /برگشت خروج/.test(m.note)).length === 3, 'both the entry and its return stay in the list', M);
  ok(!(await used(pow)), 'the use of 30 days is netted', await used(pow)); r = await rep('bypat'); ok(!r.rows.some(y => y.ref === id && y.out), 'and the use per patient', r.rows); r = await rep('flow'); x = r.rows.find(y => y.item === pow); ok(x.outq === 0 && x.inq === 10 && x.cq === 10, 'and the stock flow', x);
  r = await move({ type: 'back', cid: h.sql(`select cid from inv_moves where type='in' and item='${fix}'`)[0].cid || 'x' }); ok(!r.ok, 'a receipt cannot be taken back this way', r);
  // the sheet of one item keeps its «خروج», also for a fixture, and can be taken back too
  r = await move({ type: 'out', item: fix, n: 1, note: 'خراب' }); const c1 = h.sql(`select cid from inv_moves where type='out' and item='${fix}'`)[0].cid; ok(r.ok && q(fix) === 17 && c1, 'the exit of one item works as before', r); r = await move({ type: 'back', cid: c1 }); ok(r.ok && q(fix) === 18, 'and comes back once', r);
  // a consigned item: the supplier's units go and come back as his
  const sup = (await h.must('inventory', 'invSup', { s: { name: 'تأمین الف' }, by: 'انباردار', sendId: uuid() })).id, con = await recv({ kind: 'other', name: 'ممبران' }, 2, 900); await h.must('inventory', 'inv3', { op: 'cin', item: con, sup, n: 5, price: 700, by: 'انباردار', sendId: uuid() });
  const c0 = it(con); r = await move({ type: 'out', lines: [{ item: con, n: 3 }], plan: id }); ok(q(con) === 4 && it(con).cq === 2, 'consigned units leave first', it(con)); const cid3 = r.cid;
  r = await move({ type: 'out', lines: [{ item: con, n: 2 }], plan: id }); await move({ type: 'back', cid: cid3 }); ok(q(con) === 5 && it(con).cq === 3, 'taking the first of two entries back returns its own consigned units', it(con)); await move({ type: 'back', cid: r.cid }); ok(J(it(con)) === J(c0), 'and then the second: as before', [it(con), c0]);
  // the full delete returns the fixtures; what the storekeeper issued stays until he takes it back
  r = await move({ type: 'out', lines: [{ item: pow, n: 4 }], plan: id }); const cid4 = r.cid; r = await h.call('manager', 'm1Rep', { op: 'ptDel', id, by: 'مدیر' }); ok(r.ok && q(fix) === 20 && q(pow) === 6, 'full delete: fixtures back, the issue stays', [r, q(fix), q(pow)]);
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid: r.trash, by: 'مدیر' }); ok(r.ok && q(fix) === 18 && q(pow) === 6, 'restored: only the fixtures again', [q(fix), q(pow)]); r = await move({ type: 'back', cid: cid4 }); ok(r.ok && q(pow) === 10, 'the issue comes back by its own button', r);
  await move({ type: 'back', cid: cid2 }); const off = h.sql(`select i.id, i.qty, (select sum(delta) from inv_moves m where m.item=i.id) s from inv_items i`).filter(y => (y.s || 0) !== y.qty); ok(!off.length, 'the quantity of every item is the sum of its moves', off);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
