// settled-below-plan-corrected-back.test.mjs (server): a surgery that cost less than the plan, its difference settled, then corrected back to the plan, with money recorded for the
// prosthesis part above the prosthesis cost of that time. The settlement list asks what the header, the badge and the discharge ask: the surgery part of the plan is paid by all the money first, so
// nothing is asked today and the rest is of the prosthesis part, as on a file whose surgery was done as planned. A surgery that costs more than the plan is still asked for in full.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/settled-below-plan-corrected-back.test.mjs
import { moneyByPart } from '../../harness/money-by-part.mjs';
const T = await moneyByPart(), { h, ok, pay, plan, session, correct, settle, M } = T;
/* today and later in the header, the settlement list [surgery work, prosthesis, still to be received] (null: not in it), the discharge */
const is = async (id, now, later, list, t) => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), l = (q.settle || []).find(x => x.id === id), dis = await T.discharge(id);
  const v = { now: g.owe.d / M, later: g.owe.later.reduce((a, x) => a + x.a, 0) / M, list: l ? [l.diff / M, (l.pros || 0) / M, (l.due === undefined ? l.diff : l.due) / M] : null, dis }; ok(JSON.stringify(v) === JSON.stringify({ now, later, list, dis: now }), t + ': ' + now + ' today, ' + later + ' later, list ' + JSON.stringify(list), v); };
await T.run(async () => {
  let f = await session(await plan([[15, 's'], [21, 'p']]), 51, 21); await is(f.id, 0, 15, null, 'done as planned, 15 + 21 paid');
  f = await session(await plan([[15, 's']]), 14, 0); await settle(f.id); await pay(f.id, 21, 'p'); await correct(f, 51, 21); await is(f.id, 0, 15, [16, 21, 0], 'settled at 14, 21 paid for the prosthesis, corrected to the plan');
  const r = await h.call('staff', 'settleDone', { id: f.id, by: 'م', pays: [{ kind: 'cash', amount: 1e6 }] }); ok(!r.ok, '  the settlement takes no money', r); await settle(f.id); await is(f.id, 0, 15, null, '  settled: the same');
  f = await session(await plan([[15, 's']]), 14, 0); await settle(f.id); await pay(f.id, 21, 'p'); await correct(f, 61, 21); await is(f.id, 10, 15, [26, 21, 10], 'corrected to 10 above the plan: the 10 is asked for');
  f = await session(await plan([[15, 's']]), 14, 0); await settle(f.id); await correct(f, 51, 21); await is(f.id, 15, 21, [16, 21, 15], 'nothing paid for the prosthesis: 15 of the surgery part');
});
