// booking-card-of-new-plan.test.mjs (server): reception's booking task and surgery appointment show what is still owed of the surgery part. For a new plan (surgery part 30,000,000) on a paper file whose old
// course was paid (before the entry or on the site) that is the same amount as the step to surgery and the joint settlement ask for: the money of the old course is not in it. Run: node scripts/run-test.mjs <this file>
import { open, uuid, M } from '../paper-file-stated-balance/setup.mjs';
const { h, ok, day, paper, payAdd, cheque, end, fail } = await open();
try {
  const other = await h.add('نمونه دوم'); await h.plan(other, 'نمونه دوم'); await h.confirm(other, 'نمونه دوم', 'book');
  const check = async (t, id, owed) => { const q = await h.must('staff', 'queue', {}), T = (q.tasks || []).find(x => x.plan === id && x.kind === 'book'), A = (q.appts || []).find(x => x.plan === id && x.kind === 'surg'), x = (await h.must('staff', 'rcmJoint', { op: 'bal', ids: [id, other] })).files[0];
    ok(x.sOwe === owed && x.surg === owed && T && (T.owe || 0) === owed && (!A || (A.owe || 0) === owed), `${t}: ${owed} on the card, as the step to surgery asks`, { task: T && T.owe, appt: A && A.owe, sOwe: x.sOwe, surg: x.surg }); return A };
  for (const [t, pays, site] of [['the old course paid before the entry', [[10 * M, -30]], 0], ['5,000,000 of it paid on the site', [[5 * M, -30]], 5 * M], ['13,000,000 paid for it: 3,000,000 is of the plan', [[13 * M, -30]], 0]]) {
    const name = 'نمونه ' + t.slice(0, 9), more = t.startsWith('13') ? 3 * M : 0, f = await paper(name, 10 * M, pays); await h.travel(1); if (site) await payAdd(f.id, site); await h.confirm(f.id, name, 'book');
    await check(t, f.id, 30 * M - more); await payAdd(f.id, 25 * M, Object.assign(cheque(25 * M, 0, 1), { day: undefined })); await check(t + ', a cheque of 25,000,000 for the plan', f.id, 5 * M - more); await payAdd(f.id, 5 * M - more); await check(t + ', the rest paid', f.id, 0) }
  /* a patient without a paper file: as before */
  const id = await h.add('نمونه عادی'); await h.plan(id, 'نمونه عادی'); await h.confirm(id, 'نمونه عادی', 'book'); await check('no paper file', id, 30 * M); await payAdd(id, 10 * M); await check('no paper file, 10,000,000 paid', id, 20 * M);
} catch (e) { fail(e) }
end();
