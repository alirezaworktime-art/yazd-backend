// settling-payment-voided.test.mjs (server, and what the page's settlement sheet counts): a surgery difference is closed by a payment recorded for the surgery part, and that payment is voided or
// corrected to less. The header, the badge and the discharge ask for the money again; the difference is open again and the settlement list asks for the same. A payment that did not pay it leaves it closed.
// A plan of 30,000,000 surgery + 21,000,000 prosthesis, both paid; the surgery costs 10,000,000 more.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/settling-payment-voided.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct, is, run, M } = await moneyByPart();
const settled = id => h.sql(`select settle from plans where id='${id}'`)[0].settle, last = (id, a) => h.sql(`select id from pays where plan='${id}' and amount=${a * M} and st<>'del' order by rowid desc limit 1`)[0].id;
const cancel = (id, a) => h.must('accountant', 'paySet', { pid: last(id, a), st: 'del', by: 'م', note: 'اشتباه ثبت شد' });
const file = async (...pays) => { const f = await session(await plan([[30, 's'], [21, 'p']]), 61, 21); for (const a of pays) await pay(f.id, a); ok(settled(f.id) === 'done', pays.join(' + ') + ' paid: the difference is settled', settled(f.id)); return f; };
await run(async () => {
  { const f = await file(15); await cancel(f.id, 15); await is(f.id, 10, 0, [10, 0, 10], 'the 15,000,000 is voided'); await pay(f.id, 10); ok(settled(f.id) === 'done', '  the right amount recorded: settled'); await is(f.id, 0, 0, null, '  paid'); }
  { const f = await file(4, 6); await cancel(f.id, 4); await is(f.id, 4, 0, [10, 0, 4], 'one of its two payments is voided'); }
  { const f = await file(10), row = h.sql(`select * from pays where id='${last(f.id, 10)}'`)[0]; await h.must('staff', 'payEdit', { pid: row.id, reason: 'مبلغ اشتباه بود', by: 'مدیر', pay: { kind: 'cash', part: 's', amount: String(3 * M), note: '' } }); await is(f.id, 7, 0, [10, 0, 7], 'corrected to 3,000,000'); }
  { const f = await file(10); await cancel(f.id, 21); await is(f.id, 0, 21, null, 'the prosthesis money is voided: the difference stays settled'); }
  { const f = await file(10); await correct(f, 71, 21); await is(f.id, 10, 0, [10, 0, 10], 'corrected to 20,000,000 above the plan'); await cancel(f.id, 10); await is(f.id, 20, 0, [20, 0, 20], '  then the 10,000,000 is voided'); }
});
