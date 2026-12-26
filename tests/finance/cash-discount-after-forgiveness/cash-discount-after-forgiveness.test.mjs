// cash-discount-after-forgiveness.test.mjs (server): the 5% cash discount of the surgery part, given after an amount was forgiven, comes off what is still owed and
//  off money really paid — never off the forgiven amount, so nobody becomes a creditor for money that was not paid. Without a forgiven amount: the whole 5%, also for
//  a patient who has paid everything. A difference forgiven in a settlement takes nothing off the discount, whether the patient pays before or after it; a balance forgiven at a stop
//  does not touch the discount of what he pays afterwards.
// Run: WORKER=<bundle> node cash-discount-after-forgiveness.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 500);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, T = 51 * M;
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
/* a plan of 30,000,000 surgery + 21,000,000 prosthesis; one session of 15,000,000 + its crown 10,500,000, the surgery not finished (sess: another session) */
const mk = async (name, paid, sess) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  if (paid) await pay(id, paid); await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid();
  await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, finish: false, actual: 25.5 * M, planned: T, prs: 10.5 * M }, sess)); return id };
const stop = (id, mode) => h.must('staff', 'surgStop', { id, by: 'منشی', ex1: { mode, due: mode === 'waive' ? '' : h.today(), note: 'آزمون' } });
const bal = async id => (await h.must('staff', 'get', { id })).bal, disc = (id, op) => h.call('staff', 'm52SurgDisc', { id, op, by: 'منشی' });
try {
  const a = await mk('بیمار اول', 0); await stop(a, 'waive'); let b = await bal(a); ok(b.total === 0 && b.waived === 25.5 * M, 'the patient does not go on, the whole balance is forgiven', b);
  let i = await disc(a, 'info'), r = await disc(a, 'on'); b = await bal(a);
  ok(i.can === 0 && /بخشیده/.test(i.why) && !r.ok, 'nothing is owed any more: the discount is not offered and is refused, with the reason', { i, r });
  ok(b.total === 0 && b.credit === 0 && b.waived === 25.5 * M, 'the account stays at 0, no credit', b);
  /* partly paid, then forgiven: the money paid stays with the clinic */
  const c = await mk('بیمار دوم', 10 * M); await stop(c, 'waive'); r = await disc(c, 'on'); b = await bal(c); ok(!r.ok && b.rest === 0 && b.credit === 0, '10,000,000 paid, 15,500,000 forgiven: no credit from the discount', { r, b });
  /* a smaller amount is left to pay than the discount */
  const d = await mk('بیمار سوم', 10 * M); await stop(d, 'waive'); h.sql(`update plans set surg=json_set(surg,'$.waived',${15.2 * M}) where id='${d}'`); i = await disc(d, 'info'); r = await disc(d, 'on'); b = await bal(d);
  ok(i.can === 1 && i.amt === 300000 && r.ok && r.amt === 300000 && b.rest === 0 && b.credit === 0, '300,000 still owed: the discount is 300,000', { i, r, b });
  r = await disc(d, 'off'); b = await bal(d); ok(r.ok && b.rest === 300000, 'taken off again: 300,000 owed', { r, b });
  /* nothing forgiven: 5% of the work done (15,000,000), also when all is paid */
  const e = await mk('بیمار چهارم', 25.5 * M); await stop(e, 'collect'); r = await disc(e, 'on'); b = await bal(e); ok(r.ok && r.amt === 750000 && b.credit === 750000, 'all paid, nothing forgiven: the whole 750,000 is given back as credit', { r, b });
  /* finished with 2,000,000 more work than the plan, that difference forgiven in the settlement: the same discount (5% of the 32,000,000) before and after he pays */
  const got = []; for (const first of ['pay', 'discount']) { const id = await mk('بیمار ' + (first === 'pay' ? 'پنجم' : 'ششم'), 0, { finish: true, actual: 53 * M, prs: 21 * M });
    await h.must('consultant', 'settleDone', { id, pays: [], waive: { amount: 2 * M, note: 'هدیه' }, by: 'م' });
    if (first === 'pay') await pay(id, T); const n = await disc(id, 'info'); r = await disc(id, 'on'); if (first !== 'pay') await pay(id, T); b = await bal(id); got.push([n.can, n.amt, r.amt, b.total, b.rest]);
    ok(n.can === 1 && r.ok && r.amt > 0 && b.credit === r.amt, 'a difference forgiven in the settlement, ' + (first === 'pay' ? 'all paid, then the discount' : 'the discount, then all paid') + ': the whole discount', { n, r, b }); }
  ok(J(got[0]) === J(got[1]) && [1.6 * M, 2 * M].includes(got[0][2]), 'the same amounts in either order', got);
  /* stopped and forgiven, then he goes on and pays the new work */
  { const id = await mk('بیمار هفتم', 0); await stop(id, 'waive'); await pay(id, 500000); i = await disc(id, 'info'); ok(i.can === 1 && i.amt === 500000, 'the balance forgiven at a stop, 500,000 received since: the discount comes off that', i);
    await pay(id, 9.5 * M); i = await disc(id, 'info'); ok(i.amt === 750000, '  10,000,000 received since: the whole 750,000', i); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
