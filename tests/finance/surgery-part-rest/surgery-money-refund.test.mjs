// surgery-money-refund.test.mjs (server, and what the page's settlement sheet counts): only the surgery part (30,000,000) was paid; one implant of two with its crown costs 25,500,000 and the
//  4,500,000 above it is given back or moved to another file. That money was surgery money: when the surgery costs more again, 4,500,000 of it is owed today and the whole prosthesis part
//  waits. The header, the badge, the settlement list, the settlement sheet and the discharge say the same, and paying what the header asks brings it to nothing.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/surgery-money-refund.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct, paidOut, settle, move, is, run, M } = await moneyByPart();
const back = { refunded: async f => { await settle(f.id, { refund: 4.5 }); await paidOut(f.id); }, 'moved to another file': f => move(f.id, 4.5) };
const one = async (how, before = [[30, 's']]) => { const f = await session(await plan(before), 25.5, 10.5); if (how) await back[how](f); return f; };
await run(async () => {
  for (const how of Object.keys(back)) { const f = await one(how), open = how === 'refunded'; await session(f, 51, 21); await is(f.id, 4.5, 21, open ? [15, 10.5, 4.5] : null, how + ', then the second implant');
    await pay(f.id, 4.5); await is(f.id, 0, 21, null, '  what the header asks is paid'); }
  { const f = await one('refunded'); await correct(f, 35.5, 10.5); await is(f.id, 0, 10, [10, 0, 0], '10,000,000 more surgery work: the surgery part covers it'); }
  { const f = await one('refunded'); await correct(f, 55.5, 10.5); await is(f.id, 19.5, 10.5, [30, 0, 19.5], '30,000,000 more surgery work'); await pay(f.id, 19.5); await is(f.id, 0, 10.5, null, '  paid'); }
  /* the header is asked and paid until it asks no more: once */
  { const f = await one('refunded'); await session(f, 53, 21); let n = 0, sum = 0; for (; n < 6; n++) { const d = (await h.must('staff', 'get', { id: f.id })).owe.d; if (!(d > 0)) break; sum += d; await pay(f.id, d / M); } ok(n === 1 && sum === 6.5 * M, '2,000,000 above the plan: 6,500,000 in one payment', { n, sum }); }
  /* the whole plan was recorded for the surgery part after the surgery: what is above the surgery part paid the prosthesis */
  { const f = await session(await plan(), 51, 21); await pay(f.id, 51); await correct(f, 25.5, 10.5); await settle(f.id, { refund: 25.5 }); await paidOut(f.id); await correct(f, 51, 21); await is(f.id, 15, 10.5, [15, 10.5, 15], 'all 51,000,000 recorded for the surgery part after it, an implant and its crown refunded'); }
});
