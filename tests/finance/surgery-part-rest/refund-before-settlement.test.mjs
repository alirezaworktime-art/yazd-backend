// refund-before-settlement.test.mjs (server, and what the page's settlement sheet counts): the surgery cost less than the plan and a refund is registered, but the difference is not settled and the refund
// is not paid out. Then the surgery is corrected to more than the plan. The refund is no money of the patient any more and pays nothing of the difference: the settlement list asks for what the
// header, the badge and the discharge ask, as in a file whose difference had been settled first.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/refund-before-settlement.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct, settle, refund, is, run, M } = await moneyByPart();
const open = id => h.sql(`select amount from refunds where plan='${id}' and st='open'`).map(x => x.amount / M).join(',');
const file = async (pays, cost, crowns, back, first) => { const f = await session(await plan(pays), cost, crowns); if (first) await settle(f.id); await refund(f.id, back); return f; };
await run(async () => {
  for (const first of [0, 1]) { const f = await file([[51, 's']], 35, 21, 16, first); await correct(f, 66, 21); await is(f.id, 15, 0, [15, 0, 15], (first ? 'settled first, ' : '') + 'refund of 16,000,000 not paid out, 15,000,000 above the plan'); ok(open(f.id) === '', '  nothing is left to be given back', open(f.id));
    const r = await h.call('staff', 'settleDone', { id: f.id, by: 'م', pays: [{ kind: 'cash', amount: 16 * M }] }); ok(!r.ok, '  the settlement takes no more', r); await settle(f.id, { pay: 15 }); await is(f.id, 0, 0, null, '  paid'); }
  { const f = await file([[51, 's']], 35, 21, 16); await correct(f, 66, 21); await pay(f.id, 15); await is(f.id, 0, 0, null, 'paid as a payment of the file: settled'); }
  { const f = await file([[30, 's'], [21, 'p']], 40.5, 10.5, 10.5); await correct(f, 53, 21); await is(f.id, 2, 0, [2, 0, 2], 'the refund of a missing crown, then the crown and 2,000,000 more surgery work'); }
  { const f = await file([[70, 's']], 35, 21, 35); await correct(f, 66, 21); ok(open(f.id) === '20' && (await h.must('staff', 'get', { id: f.id })).owe.d === 0, 'what was paid covers the new cost: 15,000,000 is netted, nothing is owed', open(f.id)); await is(f.id, 0, 0, null, '  settled'); }
});
