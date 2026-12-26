// refund-paid-out-later.test.mjs (server, and what the page's settlement sheet counts): a refund is registered on one day and paid out on another. Between them the surgery costs more, so a
//  part of the refund is netted with it, or none because the patient has other credit. What is paid out is money above what the parts cost by then: the crown that is missing, not the surgery work
//  done meanwhile. A plan of 30,000,000 surgery + 21,000,000 prosthesis, all paid; one implant with its crown is placed (25,500,000).
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/refund-paid-out-later.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct, paidOut, settle, refund, is, run, M } = await moneyByPart();
const open = id => h.sql(`select amount from refunds where plan='${id}' and st='open'`).map(x => x.amount / M).join(',');
const one = async a => { const f = await session(await plan([[30, 's'], [21, 'p']]), 25.5, 10.5); await settle(f.id, { refund: a }); return f; };
await run(async () => {
  { const f = await one(25.5); await session(f, 40.5, 10.5); ok(open(f.id) === '10.5', 'the second implant without its crown takes 15,000,000 of the open refund', open(f.id)); await paidOut(f.id); await correct(f, 51, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], '  the rest is paid out and the crown comes: it waits for the prosthesis'); }
  { const f = await one(25.5); await correct(f, 35.5, 10.5); ok(open(f.id) === '15.5', '10,000,000 more surgery work is taken off the open refund', open(f.id)); await paidOut(f.id); await correct(f, 46, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], '  the rest is paid out and the crown comes'); }
  { const f = await one(25.5); await correct(f, 27.5, 10.5); await paidOut(f.id); await session(f, 53, 21); await is(f.id, 15, 10.5, [15, 10.5, 15], '2,000,000 netted, the rest paid out, then the second implant with its crown'); await pay(f.id, 15); await is(f.id, 0, 10.5, null, '  paid'); }
  /* netted twice */
  { const f = await one(25.5); await correct(f, 27.5, 10.5); await correct(f, 40.5, 10.5); ok(open(f.id) === '10.5', 'netted twice: 10,500,000 is left', open(f.id)); await paidOut(f.id); await correct(f, 51, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], '  paid out and the crown comes'); }
  /* paid out before the costs were kept with it: the file as it was on the day of the payment */
  for (const [t, more] of [['corrected', f => correct(f, 40.5, 10.5)], ['with a second session', f => session(f, 40.5, 10.5)]]) { const f = await one(25.5); await more(f); await paidOut(f.id); if (h.sql(`select count(*) n from pragma_table_info('refunds') where name='pc'`)[0].n) h.sql(`update refunds set pc=null where plan='${f.id}'`); await correct(f, 51, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], 'an earlier refund, netted in part (' + t + ') and paid out, then the crown'); }
  /* two refunds open: the older one is not touched by the netting */
  { const f = await one(10); await refund(f.id, 15.5); await correct(f, 40.5, 10.5); ok(open(f.id).split(',').reduce((s, a) => s + Number(a), 0) === 10.5, 'two open refunds, 15,000,000 netted', open(f.id)); await paidOut(f.id); await correct(f, 51, 21); await is(f.id, 0, 10.5, [0, 10.5, 0], '  paid out and the crown comes'); }
  /* nothing is netted: his other credit covers the more */
  { const f = await one(10); await correct(f, 35.5, 10.5); ok(open(f.id) === '10', 'his other credit covers 10,000,000 more surgery work: the refund stays', open(f.id)); await paidOut(f.id); const g = await h.must('staff', 'get', { id: f.id }); ok(g.bal.credit === 5.5 * M, '  5,500,000 credit is left', g.bal.credit); await correct(f, 46, 21);
    const w = (await h.must('staff', 'get', { id: f.id })).owe; ok(w.d === 0 && w.later.reduce((s, x) => s + x.a, 0) === 5 * M, '  the crown comes: nothing today, 5,000,000 for the prosthesis', w); }
});
