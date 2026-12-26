// undo-in-closed-period.test.mjs (server): the healings closed on an uncovery day of a closed accounting period keep their share. An undo of that visit (from the history, by setting
// the visit back, from the work list, or of a correction of the teeth) is refused with the reason, as every other correction of such a day; before, the share stayed on the closed
// day's invoice while its record went, so the same healings closed again were paid twice. In an open period the undo works as before, and when the accountant's own form holds the
// share the user is told. Run: WORKER=<bundle> node scripts/run-test.mjs <this file>
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = x => JSON.stringify(x).slice(0, 700);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, FEE = 210000, D1 = 'دکتر صادقی', T2 = ['LR6', 'UR6'];
const total = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const session = (id, name) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; const one = Object.values(q.session.imp)[0];
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; q.session.ucv = 1; q.session.s.ext.sel = []; q.session.st = {}; q.session.s.imp.sel = T2;
  q.session.imp = Object.fromEntries(T2.map(k => [k, Object.assign({}, one, { rs: 'new', ht: 'cover' })])); q.planned = total(id); q.actual = total(id); return q; };
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: total(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); await h.must('surgery', 'surgSave', session(id, name)); return id; };
const shares = id => h.sql(`select lines from fin_inv where plan='${id}' and st='ok'`).flatMap(v => JSON.parse(v.lines || '[]').filter(l => l.shOnly)).reduce((a, l) => a + Number(l.fee), 0);
const recs = id => h.sql(`select tooth from unc_rec where plan='${id}' order by tooth`).map(r => r.tooth).join(), marks = id => Object.keys(JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}').unc || {}).sort().join();
const workOf = id => h.tasks(id).find(t => t.kind === 'uncover' && !t.done).id, visitOf = async (id, n) => { const v = h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set'); if (v) return v.id; await h.appt(id, n, 'uncover', h.today(), workOf(id)); return h.appts(id).find(a => a.kind === 'uncover' && a.st === 'set').id; };
const newest = id => h.sql(`select id from events where plan='${id}' and undone=0 and kind<>'evUndo' order by at desc, rowid desc limit 1`)[0].id, undo = id => h.call('staff', 'evUndo', { eid: newest(id), by: 'منشی' });
const lock = d => h.must('accountant', 'finCatSave', { t: 'set', x: { lockDay: d } }), shut = r => r.ok === false && /دوره‌ی بسته/.test(r.error || '');
try {
  const svc = h.sql("select id from fin_svc where name='بستن هیلینگ'")[0].id; h.sql(`insert or replace into fin_fee (svc,payee,amount) select '${svc}', id, ${FEE} from fin_payee where kind='doctor'`);
  const N = ['بیمار یک', 'بیمار دو', 'بیمار سه', 'بیمار چهار', 'بیمار پنج'], P = []; for (const n of N) P.push(await mk(n)); const [A, B, C, D, E] = P;
  await h.travel(95); const V = {}; for (const [i, id] of [A, C, D, E].entries()) V[id] = await visitOf(id, N[P.indexOf(id)]); const wB = workOf(B), day = h.today();
  const done = (id, unc = T2) => h.must('staff', 'apptSet', { aid: V[id], st: 'done', doc: D1, unc, by: 'منشی' }), kept = (id, t, r, T = 'LR6,UR6') => ok(shut(r) && recs(id) === T && marks(id) === T && shares(id) === T.split(',').length * FEE, t, [r, recs(id), marks(id), shares(id)]);
  // ---- open period: undone and done again, one share
  await done(A); ok(shares(A) === 2 * FEE, 'two healings closed: two shares of 210,000', shares(A)); let r = await undo(A); ok(r.ok && !recs(A) && shares(A) === 0, 'open period: the undo takes the share away', [r, recs(A), shares(A)]);
  await done(A); ok(shares(A) === 2 * FEE, 'done again: two shares, not four', shares(A));
  // ---- the accountant's own form holds the share: the undo goes on and says so
  await done(E); h.sql(`update fin_inv set by='حسابدار' where plan='${E}' and st='ok' and day='${day}'`); r = await undo(E); ok(r.ok && /حسابدار/.test(r.warn || '') && !recs(E), 'the accountant\'s form of that day holds the share: the undo tells the user', r);
  // ---- a visit closed from the work list; a correction of the teeth
  await h.must('staff', 'taskDone', { id: wB, how: 'did', doc: D1, unc: T2, by: 'منشی' }); ok(shares(B) === 2 * FEE, 'closed from the work list: two shares', shares(B));
  await done(C); await done(D); await h.must('staff', 'uncFix', { id: D, day, was: T2, teeth: ['LR6'], doc: D1, by: 'منشی', sendId: uuid() }); ok(shares(D) === FEE, 'one tooth taken off by a correction: one share', shares(D));
  // ---- the period is closed up to that day
  await lock(day);
  kept(A, 'closed period, undo from the history: refused, share and record stay', await undo(A)); kept(A, 'the visit set back: refused', await h.call('staff', 'apptSet', { aid: V[A], st: 'set', by: 'منشی' }));
  ok(h.appts(A).find(a => a.id === V[A]).st === 'done', 'the visit stays done');
  kept(B, 'undo from the work list: refused', await h.call('staff', 'taskDone', { id: wB, undo: true, by: 'منشی' })); ok(h.tasks(B).find(t => t.id === wB).done === 1, 'its work stays done');
  kept(D, 'undo of the correction: refused, no tooth without a share comes back', await undo(D), 'LR6');
  await h.travel(0.5); for (const id of [A, B, C]) await h.call('staff', 'uncFix', { id, day: h.today(), was: [], teeth: T2, doc: D1, by: 'منشی', sendId: uuid() }); ok([A, B, C].every(id => shares(id) === 2 * FEE), 'the same healings recorded once more: never paid twice', [A, B, C].map(shares));
  // ---- opened again
  await lock(''); r = await undo(C); ok(r.ok && !recs(C) && shares(C) === 0, 'the period opened again: the undo works, the share goes', [r, recs(C), shares(C)]);
} catch (e) { console.log('ERR', String(e && e.stack || e).slice(0, 700)); bad++; }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
