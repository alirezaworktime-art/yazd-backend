// correction-without-change.test.mjs (server, and the formulas of the page): a recorded surgery session is opened and saved again with the same amount. The cost of the surgery did not change, so the
// money received stays in the part it was in, what is owed today stays, and a later real change is still a change. Amounts in million toman; the plan: 30 surgery + 21 prosthesis.
// Run: node scripts/run-test.mjs <this file>
import { moneyByPart } from '../../harness/money-by-part.mjs';
const { h, ok, pay, plan, session, correct: manager, edit, run, M } = await moneyByPart();
const read = async id => { const g = await h.must('staff', 'get', { id }), p = g.bal.split; return [p.S, p.sGot, p.sRest, p.P, p.pGot, p.pRest, g.owe.d].map(v => v / M); }, J = JSON.stringify;
const mark = id => { const s = JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg); return s.sessions[0].edited || {}; };
await run(async () => {
  for (const [name, before, correct] of [['paid after the surgery', 0, manager], ['paid before it', 1, manager], ['edited by the surgery login', 0, edit]]) { const f = await plan(before ? [[48, 's'], [3, 'p']] : []); await session(f, 75, 24); if (!before) { await pay(f.id, 48); await pay(f.id, 3, 'p'); }
    const was = await read(f.id); ok(before || J(was) === J([51, 48, 3, 24, 3, 21, 3]), name + ': 3 of the surgery part is owed', was);
    await correct(f, 75, 24); ok(J(await read(f.id)) === J(was), name + ': saved again without a change: the same', await read(f.id)); await correct(f, 75, 24); ok(J(await read(f.id)) === J(was) && mark(f.id).m === '', name + ': and once more', [await read(f.id), mark(f.id)]);
    await correct(f, 76, 24); const now = await read(f.id), m = mark(f.id); ok(now[0] === 52 && m.m === undefined, name + ': a tooth of work more is a change', [now, m]); await correct(f, 76, 24); ok(J(await read(f.id)) === J(now) && mark(f.id).m === m.at, name + ': saved again after it: the time of the change stays', [await read(f.id), mark(f.id), m]); }
});
