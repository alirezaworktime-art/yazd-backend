// open-settlement-sum.test.mjs (server): «تسویه‌ی باز» of the manager's settlement report is what is still open, as in reception's list: a difference settled before
//  and opened again by a correction counts only for its open part; the sum of all differences stays.
// Run: WORKER=<bundle> node open-settlement-sum.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 500);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
/* plan 51,000,000, its surgery part paid; the surgery costs `extra` more */
const mk = async (name, extra) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 30 * M, by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid();
  await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, finish: true, actual: 51 * M + extra, planned: 51 * M, prs: 21 * M })); return id };
const report = async () => (await h.must('manager', 'mgrReport', { kind: 'settle', from: h.today(), to: h.today() })).tot;
const list = async () => ((await h.must('staff', 'queue', { ver: '', qh: '' })).settle || []).reduce((a, x) => a + x.diff, 0);
try {
  const a = await mk('بیمار اول', 10 * M); let t = await report(); ok(t.pend === 1 && t.pendv === 10 * M, 'nothing settled yet: 10,000,000 open', t);
  await h.must('staff', 'settleDone', { id: a, by: 'منشی', pays: [{ kind: 'cash', amount: 10 * M, note: 'تسویه‌ی اختلاف جراحی' }], note: '' }); t = await report(); ok(t.pend === 0 && t.pendv === 0, 'settled: nothing open', t);
  const s = (await h.must('manager', 'get', { id: a })).surg.sessions[0]; await h.must('manager', 'surgFix', { id: a, n: 1, session: s, actual: 68 * M, prs: 21 * M, by: 'مدیر' });
  t = await report(); let l = await list(); ok(l === 7 * M && t.pend === 1 && t.pendv === 7 * M, 'corrected to 17,000,000 over the plan: 7,000,000 open, in both places', { t, l }); ok(t.upv === 17 * M, 'the whole difference is still 17,000,000', t);
  await mk('بیمار دوم', -4 * M); t = await report(); l = await list(); ok(l === 3 * M && t.pend === 2 && t.pendv === 3 * M, 'with a second file 4,000,000 under the plan: 3,000,000, in both places', { t, l });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
