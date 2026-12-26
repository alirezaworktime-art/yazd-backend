// statement-after-new-plan.test.mjs (server + the page's formula): a new plan is confirmed on a paper file, and «حساب تسویه است» or a remaining debt of the paper course is
// saved only afterwards. The money received on the site before that plan existed had paid the paper course; the statement leaves it there, so no debt of the new plan
// disappears, and a statement changed to one that says the same changes nothing. What was given back before the plan is not asked for again.
// Run: node scripts/run-test.mjs <this file>
import { open, M } from './setup.mjs';
const { h, ok, day, paper, resave, bal, payAdd, cheque, form, same, refund, end, fail } = await open();
let n = 0; const PLAN = 51 * M;
try {
  /* a paper file, what happens to it before the new plan (before), the plan, what happens after it (after), then the statement st: the file owes `was` before it and `owed` after it */
  const run = async (t, cost, pays, stated, before, after, st, was, owed) => {
    const name = 'نمونه طرح تازه ' + (++n), f = await paper(name, cost, pays, stated); await h.travel(1); await before(f.id, f); await h.confirm(f.id, name, 'book'); await after(f.id, f);
    let b = await bal(f.id); ok(b.rest === was, t + ': owes ' + was + ' before the statement', b); await same(f.id, t + ', before the statement');
    const F = await form(f.id, st), r = await resave(f, st); b = await bal(f.id); ok(r.ok && b.rest === owed && F.bal === owed && b.listDebt === owed, t + ': owes ' + owed + ' after it, as the form showed', [r, F, b]); await same(f.id, t + ', after the statement');
    const c = await resave(f, {}), b2 = await bal(f.id); ok(c.ok && b2.rest === b.rest && b2.total === b.total, t + ': the form saved again changes nothing', [b, b2]); return f; };
  const pays = v => id => payAdd(id, v), none = async () => { };
  const ZERO = { settled: false, rem: '0' }, SETTLED = { settled: true, rem: '' }, E5 = [[5 * M, -30]];
  await run('the old debt of 5,000,000 paid on the site, then the plan and 4,000,000 for it, «remaining debt 0»', 10 * M, E5, {}, pays(5 * M), pays(4 * M), ZERO, 47 * M, 47 * M);
  await run('the same with «settled»', 10 * M, E5, {}, pays(5 * M), pays(4 * M), SETTLED, 47 * M, 47 * M);
  await run('the same, nothing paid for the plan yet', 10 * M, E5, {}, pays(5 * M), none, SETTLED, PLAN, PLAN);
  await run('settled after 2,000,000 on the site, changed to «remaining debt 0»', 10 * M, E5, {}, async (id, f) => { await payAdd(id, 2 * M); await resave(f, { settled: true }) }, pays(4 * M), ZERO, 47 * M, 47 * M);
  await run('a stated debt of 2,000,000 paid on the site, changed to «settled»', 10 * M, E5, { rem: '2000000' }, pays(2 * M), pays(4 * M), SETTLED, 47 * M, 47 * M);
  await run('stated above the entered cost and paid on the site, changed to «settled»', 10 * M, [[9 * M, -30]], { rem: '3000000' }, pays(3 * M), pays(4 * M), SETTLED, 47 * M, 47 * M);
  await run('2,000,000 of the old 5,000,000 paid, «settled» lets the other 3,000,000 go', 10 * M, E5, {}, pays(2 * M), pays(4 * M), SETTLED, 50 * M, 47 * M);
  await run('paid 7,000,000 on the site for an old debt of 5,000,000: the 2,000,000 above it is of the plan', 10 * M, E5, {}, pays(7 * M), none, SETTLED, 49 * M, 49 * M);
  await run('a new remaining debt of 1,000,000', 10 * M, E5, {}, pays(5 * M), pays(4 * M), { rem: '1000000' }, 47 * M, 48 * M);
  await run('a creditor whose 3,000,000 was given back before the plan', 10 * M, [[13 * M, -30]], {}, id => refund(id, 3 * M), pays(4 * M), SETTLED, 47 * M, 47 * M);
  await run('the plan paid too, and the whole credit of 12,000,000 given back after it', 10 * M, [[13 * M, -30]], {}, none, async id => { await payAdd(id, 60 * M); await refund(id, 12 * M) }, SETTLED, 0, 0);
  // ---- cheques: an earlier one in hand and a payment on the site; and one of the site that bounced after the plan, let go by the statement
  await run('an earlier cheque of 3,000,000 and 2,000,000 on the site', 10 * M, E5, {}, async id => { await payAdd(id, 3 * M, cheque(3 * M, -10, 1)); await payAdd(id, 2 * M) }, pays(4 * M), SETTLED, 47 * M, 47 * M);
  let ch = ''; await run('a cheque of the site for the old debt, bounced after the plan: the statement lets it go', 10 * M, E5, {}, async id => { ch = (await payAdd(id, 5 * M, Object.assign(cheque(5 * M, 0, 2), { day: undefined }))).id },
    async id => { await h.must('accountant', 'paySet', { pid: ch, st: 'bounce' }); await payAdd(id, 4 * M) }, SETTLED, 52 * M, 47 * M);
} catch (e) { fail(e) }
end();
