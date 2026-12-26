// refused-settlement-leaves-no-line.test.mjs (server): the history line «هزینه‌ی جراحی هنگام تسویه دوباره حساب شد» is written together with the settlement.
// A settlement the server refuses after the recount (here: a refund the patient has not paid for) stores nothing, so it leaves no such line either, however
// often it is tried; the settlement that is recorded leaves exactly one, with the amounts it really moved between.
// Run: WORKER=<bundle> node refused-settlement-leaves-no-line.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1e6;
const row = id => h.sql(`select total, settle, surg from plans where id='${id}'`)[0], sg = id => JSON.parse(row(id).surg || '{}');
const lines = id => h.sql(`select detail from events where plan='${id}' and kind='fx5ac' order by at`).map(e => e.detail);
try {
  const nm = 'بیمار تسویه‌ی ردشده', id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book');
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  let r = await h.call('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); if (!r.ok) { await h.call('staff', 'q9Allow', { id, reason: 'آزمون', sendId: uuid() }); r = await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); }
  const T = Number(row(id).total), q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action;
  Object.assign(q, { sendId: uuid(), finish: true, actual: T - 4 * M, planned: T, pm: 1, cnt: 1, exact: 1 }); q.session.at = new Date().toISOString();
  r = await h.call('surgery', 'surgSave', q); ok(r.ok && row(id).settle === 'pending' && sg(id).actual === T - 4 * M, 'a finished surgery 4,000,000 below the plan waits for its settlement', { r, settle: row(id).settle, actual: sg(id).actual });
  /* the consultant's page counts 500,000 less than the recorded cost and asks for a refund of money the patient never paid */
  const ask = () => h.call('consultant', 'settleDone', { id, refund: { amount: 4.5 * M, note: 'کارت به کارت' }, note: '', pays: [], by: 'مشاور', actual: T - 4.5 * M, cnt: 1, exact: 1, sendId: uuid() });
  for (const n of [1, 2]) { r = await ask();
    ok(r && r.ok === false && row(id).settle === 'pending' && sg(id).actual === T - 4 * M, 'try ' + n + ': the settlement is refused and the recorded cost stays', { r, settle: row(id).settle, actual: sg(id).actual });
    ok(lines(id).length === 0, 'try ' + n + ': a refused settlement leaves no history line of a recount', lines(id)); }
  /* the same recount with nothing to pay back is recorded: one line, from the recorded cost to the recount */
  r = await h.call('consultant', 'settleDone', { id, refund: null, note: '', pays: [], by: 'مشاور', actual: T - 4.5 * M, cnt: 1, exact: 1, sendId: uuid() });
  ok(r && r.ok && row(id).settle === 'done' && sg(id).actual === T - 4.5 * M, 'the settlement without a refund is recorded with the recount', { r, settle: row(id).settle, actual: sg(id).actual });
  ok(lines(id).length === 1 && lines(id)[0] === 'از ' + (T - 4 * M) + ' به ' + (T - 4.5 * M), 'the recorded settlement leaves exactly one line, from the recorded cost to the recount', lines(id));
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
