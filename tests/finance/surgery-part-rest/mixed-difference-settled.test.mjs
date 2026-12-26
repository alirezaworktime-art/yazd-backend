// mixed-difference-settled.test.mjs (server, and what the page's settlement sheet counts): a surgery with more surgery work and a crown less than the plan is settled: 15,000,000 more work and
//  10,500,000 less prosthesis are a difference of 4,500,000. The money paid for the surgery part paid that work. When the missing crown comes into the file later it waits for the prosthesis;
//  as far as the prosthesis part is paid already (its money above its cost had paid the surgery work) the surgery work is owed instead. The header, the badge, the settlement list, the
//  settlement sheet and the discharge say the same. A plan of 30,000,000 surgery + 21,000,000 prosthesis.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/mixed-difference-settled.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct, settle, is, run, M } = await moneyByPart();
/* paid: 30,000,000 for the surgery and p for the prosthesis; one crown is missing and the surgery work costs 45,000,000; what is still owed is paid for the surgery part, which settles the difference */
const settled = async (p, work = 45) => { const f = await session(await plan([[30, 's'], [p, 'p']]), work + 10.5, 10.5); await pay(f.id, work + 10.5 - 30 - p); ok(h.sql(`select settle from plans where id='${f.id}'`)[0].settle === 'done', p + ' paid for the prosthesis: the difference is settled'); return f; };
await run(async () => {
  { const f = await settled(10.5); await is(f.id, 0, 0, null, '  nothing is owed'); await correct(f, 66, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], '  the crown comes: it waits for the prosthesis'); await pay(f.id, 10.5, 'p'); await is(f.id, 0, 0, null, '  the prosthesis part is paid'); }
  for (const how of ['the payments of the file', 'the settlement']) { const f = await settled(10.5); await session(f, 81, 21); await is(f.id, 15, 10.5, [15, 10.5, 15], '  the second implant with its crown'); if (how === 'the settlement') { const r = await h.call('staff', 'settleDone', { id: f.id, by: 'م', pays: [{ kind: 'cash', amount: 15 * M + 1000 }] }); ok(!r.ok, '  no more than it is received', r); await settle(f.id, { pay: 15 }); } else await pay(f.id, 15);
    await is(f.id, 0, 10.5, null, '  received in ' + how); await correct(f, 85, 21); await is(f.id, 4, 10.5, [4, 0, 4], '  4,000,000 more surgery work afterwards'); }
  /* the whole prosthesis part was paid before the surgery: 10,500,000 of it stood for the surgery work until the crown came */
  { const f = await settled(21, 42); await correct(f, 63, 21); await is(f.id, 10.5, 0, [10.5, 0, 10.5], '  the crown comes: the surgery work is owed'); }
  { const f = await settled(15, 42); await correct(f, 63, 21); await is(f.id, 4.5, 6, [4.5, 6, 4.5], '  the crown comes: each part by what was paid for it'); }
  /* «فقط پایه ایمپلنت»: the crowns leave the file; the surgery work that was settled stays settled */
  { const f = await settled(10.5); h.sql(`update plans set nid='5123456712', data=json_set(data,'$.h.nid','5123456712') where id='${f.id}'`); const d = JSON.parse(h.sql(`select data from plans where id='${f.id}'`)[0].data), x = d.h, S = 30 * M;
    await h.must('staff', 'queueUpdate', { id: f.id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly: 1 }, type: { was: { S, P: 21 * M }, parts: { S, P: 0 }, total: S } });
    const g = await h.must('staff', 'get', { id: f.id }); ok(g.bal.total === 45 * M && g.bal.credit === 10.5 * M, '  «فقط پایه»: the file costs its surgery work, the prosthesis money is his credit', g.bal); ok(h.sql(`select settle from plans where id='${f.id}'`)[0].settle === 'done', '  no difference is open again', h.sql(`select settle, surg from plans where id='${f.id}'`)[0]); }
});
