// reconfirmed-plan-month.test.mjs (server): the value of a confirmed plan is in the same month on the manager dashboard and in the management reports.
// A plan is confirmed today; forty days later reception opens it for the doctor again and the consultant confirms it once more (plans.doneAt moves to
// that day). The dashboard («ارزش طرح‌های تأییدشده», «ماه به ماه») keeps the plan on the day of its first confirmation, the day the reports
// «درآمد و دریافتی ماهانه» and «روند ماهانه» use, so a past month of the dashboard does not change afterwards.
// Run: node scripts/run-test.mjs tests/reports/reconfirmed-plan-month/reconfirmed-plan-month.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => String(JSON.stringify(x)).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), tday = iso => iso ? new Date(Date.parse(iso) + 3.5 * 36e5).toISOString().slice(0, 10) : '';
/* the confirmed plans of the dashboard answer: [confirm day, value] */
const dash = async () => { const j = await h.must('manager', 'stats', {}); return j.plans.filter(r => j.S[r[0]] === 'confirmed' || j.S[r[0]] === 'modified').map(r => [tday(j.S[r[2]]), r[3]]) };
const val = async (kind, from, to) => (await h.must('manager', 'mgrReport', { kind, from, to })).rows.reduce((a, r) => a + (r.val || 0), 0);
try {
  const name = 'بیمار تأیید دوباره', id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const d0 = h.today(), T = Number(h.sql(`select total from plans where id='${id}'`)[0].total);
  ok(T > 0 && J(await dash()) === J([[d0, T]]), 'confirmed today: the dashboard has the plan on today', await dash());
  await h.travel(40); const d1 = h.today();
  const hh = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data).h, patient = Object.assign({}, REC.queueAdd[0].req.patient, { name, nid: hh.nid, phone: hh.phone, date: hh.date });
  await h.must('staff', 'queueReopen', { id, patient, by: 'منشی', sendId: uuid() }); await h.plan(id, name); await h.confirm(id, name, 'book');
  const o = h.sql(`select status, doneAt, total from plans where id='${id}'`)[0], T1 = Number(o.total);
  ok((o.status === 'confirmed' || o.status === 'modified') && tday(o.doneAt) === d1, 'forty days later the plan is opened for the doctor and confirmed again', o);
  const D = await dash();
  ok(J(D) === J([[d0, T1]]), 'the dashboard keeps the plan on the day of its first confirmation', [D, d0, d1]);
  ok(await val('rev', d0, d0) === T1 && await val('rev', d1, d1) === 0, '«درآمد و دریافتی ماهانه»: the value is on the first day, nothing on the second', [await val('rev', d0, d0), await val('rev', d1, d1)]);
  ok(await val('monthly', d0, d0) === T1 && await val('monthly', d1, d1) === 0, '«روند ماهانه»: the same', [await val('monthly', d0, d0), await val('monthly', d1, d1)]);
} catch (e) { console.log('ERR ' + (e && e.stack || e)); bad++ }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
