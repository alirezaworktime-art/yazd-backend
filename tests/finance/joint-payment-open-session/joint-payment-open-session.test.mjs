// joint-payment-open-session.test.mjs (server): a joint payment first fills what the first file still owes of its surgery part. The «سایر خدمات» of a surgery session that is not closed yet are in that
// part, as in the sheet of its receipts: the first file gets their money at once, and closing the surgery (which only moves them into its cost) asks no question about the split.
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/joint-payment-open-session/joint-payment-open-session.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 900))); if (!c) bad++ };
/* the recorded plan: surgery part 30,000,000, prosthesis part 21,000,000 */
const h = await start(), booked = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const t = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), t.id); return id };
const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
/* one session; more: what the work done so far costs above the plan; oth: other services; later: a second session, with no more implants */
const session = async (id, finish, more, oth, later) => { if (h.sql(`select queue q from plans where id='${id}'`)[0].q !== 'surgery') { await h.must('staff', 'q9Allow', { id, reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id }) }
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(REC.surgSave[0].req.id).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.actual += more; q.prs = 21 * M; q.finish = finish; if (oth) q.session.oth = oth; if (later) q.session.s.imp.sel = [];
  return h.must('surgery', 'surgSave', q) };
const J = (op, x) => h.must('staff', 'rcmJoint', { op, by: 'م', ...x }), paid = id => h.sql(`select coalesce(sum(amount),0) s from pays where plan='${id}' and st='ok'`)[0].s;
/* what the first file owes of its surgery part: in the joint form, and in the sheet of its receipts once the surgery has begun */
const same = async (a, b, t, want) => { const j = await h.must('staff', 'get', { id: a }), A = (j.bal.part || {}).acc, f = (await J('bal', { ids: [a, b] })).files[0]; ok(f.sOwe === want && (!A || Math.max(0, A.cost - A.got) === want), t, { joint: f, sheet: A, owe: j.owe }); return j };
const asked = j => (j.joint || []).filter(x => x.ask);
try {
  const b = await booked('پرونده‌ی دوم'), a = await booked('پرونده‌ی اول'), OTH = [{ t: 'کار اضافه', amt: 5 * M, u: 1 }];
  await pay(a, 30 * M); await same(a, b, 'before the surgery nothing is owed of the part', 0);
  await session(a, false, 0, OTH); await same(a, b, 'the other service of the session, 5,000,000, is owed', 5 * M);
  const r = await J('pay', { ids: [a, b], jid: 'jointOpenSess01', rows: [{ kind: 'cash', amount: 3 * M }, { kind: 'cash', amount: 4 * M }] });
  ok(r.sa === 5 * M && r.sb === 2 * M && JSON.stringify(r.split) === JSON.stringify([[3 * M, 0], [2 * M, 2 * M]]) && paid(a) === 35 * M && paid(b) === 2 * M, 'a joint payment of 7,000,000 pays it first, 2,000,000 goes to the second file', r);
  let j = await same(a, b, 'nothing is left of it', 0); ok(!asked(j).length, 'no question about the split', j.joint);
  await h.travel(1); await session(a, true, 5 * M, null, true); j = await same(a, b, 'the surgery is closed, with it in its cost', 0);
  ok(j.bal.total === 56 * M && j.bal.rest === 21 * M && !j.owe.d && !asked(j).length, 'the file waits for its prosthesis part only, and nobody is asked to split again', { bal: j.bal, owe: j.owe, joint: j.joint });
  // ---- without other services the open session changes nothing
  const c = await booked('پرونده‌ی سوم'); await pay(c, 12 * M); await session(c, false, 0); await same(c, b, 'an open session without other services: the rest of the part', 18 * M);
  // ---- before the surgery the money of the prosthesis part stands for the surgery part, as the referral counts it
  const d = await booked('پرونده‌ی چهارم'); await pay(d, 12 * M); await pay(d, 8 * M, 'p'); await same(d, b, 'before the surgery: 30,000,000 less all that was paid', 10 * M);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
