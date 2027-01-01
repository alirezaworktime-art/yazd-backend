// forgiven-in-cancelling-changes.test.mjs (server): the surgery became dearer and the prosthesis cheaper by as much, so the difference of the file is 0, and a part of the surgery debt was forgiven in the
// settlement. Saving the session again with the same amounts keeps what was forgiven; a correction to cheaper work still takes it down. Amounts in million toman; the plan: 30 surgery + 21 prosthesis.
// Run: node scripts/run-test.mjs <this file>
import { uuid } from '../../harness/audit/A.mjs';
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, plan, session, correct, settle, run, M } = await moneyByPart();
const read = async id => { const g = await h.must('staff', 'get', { id }), s = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); return [g.bal.total, g.bal.rest, g.bal.credit, g.owe.d].map(v => v / M).concat((s.wvLog || []).reduce((t, x) => t + x.a, 0) / M, g.settle || ''); }, J = JSON.stringify;
await run(async () => {
  { const name = 'corrected', again = correct, f = await plan([[20, 's']]); await session(f, 50, 16); await settle(f.id, {}).catch(() => 0); await correct(f, 51, 16);
    const r = await h.call('staff', 'settleDone', { id: f.id, by: 'م', pays: [], waive: { amount: M, note: 'آزمون بخشودن' }, sendId: uuid() }), was = await read(f.id);
    ok(r.ok && was[4] === 1 && was[0] === 50, name + ': 1 forgiven, a difference of 0', [r, was]); await again(f, 51, 16); ok(J(await read(f.id)) === J(was), name + ': saved again without a change: still forgiven', [was, await read(f.id)]);
    await correct(f, 46, 16); const now = await read(f.id); ok(now[2] === 0 && now[0] === 46 && now[4] === 0, name + ': cheaper work takes it down', now); }
});
