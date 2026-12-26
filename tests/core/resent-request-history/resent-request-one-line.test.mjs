// resent-request-one-line.test.mjs (server): a request sent again with the same sendId (the page's own resend after a slow answer, or the offline queue) is answered from
// the first result. It was done once, so the patient's history and the manager's change log hold it once: a surgery session (not the last one, and the one that ends
// the surgery), an appointment, a payment and a settlement of the surgery difference. Amounts and rows are single, as before.
// Run: WORKER=<bundle> node resent-request-one-line.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, M = 1e6;
const row = id => h.sql(`select total, settle, surg from plans where id='${id}'`)[0], sg = id => JSON.parse(row(id).surg || '{}');
const lines = (id, kind) => h.sql(`select title from events where plan='${id}' and kind='${kind}' order by at`).map(e => e.title);
const logged = (id, action) => Number(h.sql(`select count(*) c from audit where action='${action}' and target='${id}'`)[0].c);
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  let r = await h.call('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); if (!r.ok) { await h.call('staff', 'q9Allow', { id, reason: 'آزمون', sendId: uuid() }); r = await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); } return id; };
const session = (id, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); const T = Number(row(id).total); return Object.assign(q, { sendId: uuid(), actual: T, planned: T, pm: 1, cnt: 1, exact: 1 }, x); };
try {
  await h.call('accountant', 'finSync', {});
  for (const [tag, finish] of [['a session that leaves the surgery open', false], ['the session that ends the surgery', true]]) { const id = await pre('بیمار ارسال دوباره ' + (finish ? 'دو' : 'یک')), q = session(id, { finish });
    const a = await h.call('surgery', 'surgSave', q), n1 = lines(id, 'surgSave').length, b = await h.call('surgery', 'surgSave', q), g = sg(id);
    ok(a.ok && b.ok && b.n === 1 && g.sessions.length === 1 && g.actual === Number(row(id).total), tag + ': sent twice with one sendId, recorded once with the same amount', { a, b, n: g.sessions.length, actual: g.actual });
    ok(n1 === 1 && lines(id, 'surgSave').length === 1, tag + ': one line in the patient\'s history', lines(id, 'surgSave'));
    ok(logged(id, 'surgSave') === 1, tag + ': one row in the change log', logged(id, 'surgSave')); }
  { const id = await pre('بیمار ارسال دوباره سه'), nm = 'بیمار ارسال دوباره سه';
    const ap = { appt: { plan: id, name: nm, phone: '09131234567', day: h.today(), time: '11:00', dur: '30', kind: 'visit', doc: 'دکتر سید مجتبی علویکیا', note: '', by: 'منشی', onl: '0' }, aid: '', task: '', sendId: uuid() };
    let a = await h.call('staff', 'apptSave', ap), b = await h.call('staff', 'apptSave', ap);
    ok(a.ok && b.ok && Number(h.sql(`select count(*) c from appts where plan='${id}' and time='11:00'`)[0].c) === 1 && lines(id, 'apptSave').filter(t => /ویزیت/.test(t)).length === 1, 'an appointment sent twice: one appointment, one history line', { a, b, lines: lines(id, 'apptSave') });
    const pb = { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: M, by: 'م', note: '' }, sendId: uuid() };
    a = await h.call('staff', 'payAdd', pb); b = await h.call('staff', 'payAdd', pb);
    ok(a.ok && b.ok && Number(h.sql(`select count(*) c from pays where plan='${id}'`)[0].c) === 1 && lines(id, 'payAdd').length === 1, 'a payment sent twice: one payment, one history line', { a, b, lines: lines(id, 'payAdd') });
    /* a surgery 3,000,000 above the plan, settled in cash: the settlement sent twice */
    const q = session(id, { finish: true }); q.actual += 3 * M; a = await h.call('surgery', 'surgSave', q); ok(a.ok && row(id).settle === 'pending', 'a surgery above the plan waits for its settlement', { a, settle: row(id).settle });
    const st = { id, refund: null, note: '', pays: [{ kind: 'cash', amount: 3 * M, pos: '', note: 'تسویه‌ی اختلاف جراحی' }], by: 'منشی', sendId: uuid() };
    a = await h.call('staff', 'settleDone', st); b = await h.call('staff', 'settleDone', st);
    ok(a.ok && b.ok && h.sql(`select amount from pays where plan='${id}' and id like 'st-%'`).length === 1 && lines(id, 'settleDone').length === 1, 'a settlement sent twice: one payment of the difference, one history line', { a, b, lines: lines(id, 'settleDone') }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
