// wait-times-skip-paper.test.mjs (fa1 O, cross-review of item G): the report «زمان‌ها» (mgrReport kind times) measures waits between real times only. A paper file (id arc-…)
// has no real timestamps — getPaperFileSaleAndDates gives its file day, sessions and delivery a fixed noon — so it is left out of every duration row and of the
// per-doctor table (before: 0 days «پذیرش تا تحویل پروتز», 0.x days «جراحی اول تا پایان جراحی»); the other reports keep counting it on its real day.
// Run: node scripts/run-test.mjs tests/reports/wait-times-skip-paper/wait-times-skip-paper.test.mjs
import { start, uuid } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const W = ms => new Promise(r => setTimeout(r, ms));
const h = await start().catch(async () => { await W(3000); return start() });
const t0 = h.today(), d0 = n => new Date(Date.parse(t0) + n * 864e5).toISOString().slice(0, 10);
const OLD = d0(-400), OLD2 = d0(-380), DOC = 'دکتر کاغذی';
const arc = (name, lines, pays, extra) => h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: Object.assign({ v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc: DOC, pfile: '', lines, pays, disc: {}, settled: false, rem: '', open: false }, extra || {}) });
const imp = (day, tooth, price) => ({ id: 'l' + uuid().slice(0, 10), k: 'imp', day, doc: DOC, teeth: [tooth], n: 1, price, imp: { [tooth]: { b: 'Root', d: '4', l: '10' } } });
const cash = (day, amount) => ({ id: 'p' + uuid().slice(0, 12), amount, day, meth: 'cash', note: '' });

/* paper files: P1 finished and delivered (two sessions 20 days apart), P2 still in treatment (one session), F gets a new confirmed plan later */
const P1 = (await arc('کاغذی یک', [imp(OLD, 'UR6', 10000000), imp(OLD2, 'UL6', 10000000)], [cash(OLD, 5000000)])).id;
const P2 = (await arc('کاغذی دو', [imp(OLD, 'LR6', 8000000)], [], { open: true, type: 'fix', stage: 'impr' })).id;
const F = (await arc('کاغذی طرح تازه', [imp(OLD, 'UR5', 9000000)], [cash(OLD, 4000000)])).id;
ok([P1, P2, F].every(x => String(x).startsWith('arc-')), 'three paper files saved', [P1, P2, F]);
/* a normal file with real times: received today, plan, confirmed 2 days later, operated 5 days after that (one session) */
const A = await h.add('بیمار الف'); await h.plan(A, 'بیمار الف'); await h.travel(2); await h.confirm(A, 'بیمار الف');
await h.travel(1); await h.confirm(F, 'کاغذی طرح تازه'); /* a new plan on the paper file F (data.fx4c) */
await h.travel(4); { const tk = h.tasks(A).find(t => t.kind === 'book'); await h.appt(A, 'بیمار الف', 'surg', h.today(), tk.id); }
await h.must('consultant', 'payAdd', { id: A, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 60000000, by: 'م', note: '' }, sendId: uuid() });
await h.must('staff', 'toSurgery', { id: A }); await h.surg(A, 'بیمار الف');
const t1 = h.today(), ALL = { from: d0(-420), to: t1 }, PAPER = { from: d0(-420), to: d0(-370) };
const sA = h.sql(`select json_extract(surg,'$.finishedAt') sf, surgN from plans where id='${A}'`)[0];
const sP = h.sql(`select id, json_extract(surg,'$.finishedAt') sf, json_extract(pros,'$.stage') st, json_extract(data,'$.fx4c') c4 from plans where id like 'arc-%' order by id`);
ok(Number(sA.surgN) === 1 && !sA.sf, 'the normal file was operated (one session, surgery not finished yet)', sA);
ok(sP.length === 3 && sP.some(x => x.sf) && sP.some(x => x.st === 'done') && sP.some(x => Number(x.c4) === 1), 'paper files as stored: a finished surgery and a delivered prosthesis typed in, one with a new confirmed plan', sP);

const mr = (kind, per, extra) => h.must('manager', 'mgrReport', Object.assign({ kind, from: per.from, to: per.to }, extra || {}));
const tm = await mr('times', ALL), row = k => tm.rows.find(x => x.k === k) || {}, tab = tm.rows.map(x => [x.k, x.n, x.avg]);
ok(tm.rows.length === 7 && tm.metrics.length === 7, 'times still has its seven rows', tab);
ok(row('c_pd').n === 0 && row('sf_pd').n === 0 && row('s1_sf').n === 0, 'no «پذیرش تا تحویل پروتز», «پایان جراحی تا تحویل پروتز» or «جراحی اول تا پایان جراحی» from a paper file (no real surgery-end / delivery time)', tab);
ok(row('ca_s1').n === 1 && row('c_ca').n === 1 && row('cons_ca').n <= 1 && row('c_cons').n <= 1, 'every duration row counts the normal file only', tab);
ok(tm.rows.every(x => x.n <= 1), 'no row has more than the one normal file', tab);
ok(row('ca_s1').avg >= 4.5 && row('ca_s1').avg <= 5.5 && row('c_ca').avg >= 1.5 && row('c_ca').avg <= 2.5, 'the normal file keeps its real waits (confirm 2 days after reception, surgery 5 days after confirm)', tab);
ok(!tm.byDoc.some(x => x.doc === DOC) && tm.byDoc.reduce((a, x) => a + x.n, 0) === 1, 'per-doctor table: no paper file, one patient in all', tm.byDoc);
{ const tp = await mr('times', PAPER), tf = await mr('times', ALL, { f: { doc: DOC } });
  ok(tp.rows.every(x => x.n === 0 && x.avg === null) && tp.byDoc.length === 0, 'the period of the paper treatments: no duration at all (not zero days)', tp.rows.map(x => [x.k, x.n, x.avg]));
  ok(tf.rows.every(x => x.n === 0) && tf.byDoc.length === 0, 'filtered to the paper files\' doctor: no duration', tf.rows.map(x => [x.k, x.n, x.avg])); }
/* the other reports keep counting the paper files on their real day */
{ const fu = await mr('funnel', PAPER), n = k => (fu.rows.find(x => x.k === k) || {}).n;
  ok(n('recv') === 3 && n('conf') >= 2 && n('surg') === 3, 'funnel: the paper files are still received / confirmed / operated in their old period', fu.rows.map(x => [x.k, x.n]));
  const mo = await mr('monthly', PAPER), s = k => mo.rows.reduce((a, x) => a + (Number(x[k]) || 0), 0);
  ok(s('recv') === 3 && s('ses') === 4 && s('pdone') >= 1 && s('got') === 9000000, 'monthly: paper files, sessions, delivery and payments on their real days', mo.rows);
  const im = await mr('imp', PAPER); ok(im.rows.length === 4, 'implants of the paper sessions still counted', im.rows); }
h.stop();
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
