// correction-keeps-count-mark.test.mjs (server): the mark of a surgery session that its amount was counted with the general discount by plan part
// (ses.gdp) is the stored session's own. The same-day edit (surgEdit) and the correction from the patient file (surgFix) keep it whatever the request
// carries: a marked session corrected by a request without it stays marked, a session recorded before (no mark) corrected by a request with it stays
// without. A further session of a file that has an earlier session without the mark is recorded without it too, so the whole file stays on one count.
// A page still open from before that count says which sessions it saw but not which plan: its amount for a marked file is refused with «refresh the page», nothing is changed.
// Run: WORKER=<bundle> node correction-keeps-count-mark.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 600))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const marks = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg).sessions.map(s => s.gdp === undefined ? 'none' : s.gdp);
const mk = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() }); await h.must('staff', 'toSurgery', { id }); return id };
/* the patient is sent to surgery again for a further session */
const refer = async id => { await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.call('staff', 'q9Allow', { id, reason: 'آزمون' }); const tk = h.tasks(id).find(t => t.kind === 'book' && !t.done); if (tk) await h.appt(id, 'x', 'surg', h.today(), tk.id);
  return h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون', by: 'منشی' }) };
const body = (id, name, mark, fin = true) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = fin; q.planned = T(id); q.actual = T(id); if (mark) q.session.gdp = 1; else delete q.session.gdp; return q };
try {
  const run = async (tag, act, m0, m1) => { const nm = 'بیمار علامت ' + tag, id = await mk(nm);
    let r = await h.call('surgery', 'surgSave', body(id, nm, m0)); ok(r.ok && marks(id)[0] === (m0 ? 1 : 'none'), tag + ': session recorded ' + (m0 ? 'with' : 'without') + ' the mark', { r, marks: marks(id) });
    const q = body(id, nm, m1); q.n = 1; r = await h.call(act === 'surgFix' ? 'manager' : 'surgery', act, q);
    ok(r && r.ok && marks(id).length === 1 && marks(id)[0] === (m0 ? 1 : 'none'), tag + ': ' + act + ' from a request ' + (m1 ? 'with' : 'without') + ' the mark: the stored session keeps its own', { r, marks: marks(id) }) };
  await run('A', 'surgEdit', true, false);   /* a marked session, same-day edit from a request without the mark */
  await run('B', 'surgEdit', false, true);   /* a session recorded before, same-day edit carrying the mark */
  await run('C', 'surgFix', true, false);    /* a marked session, file correction without the mark */
  await run('D', 'surgFix', false, true);    /* a session recorded before, file correction carrying the mark */
  /* a file with an earlier session without the mark: the next session cannot be on the other count */
  for (const [tag, m0, want] of [['E', false, 'none'], ['F', true, 1]]) { const nm = 'بیمار دو جلسه ' + tag, id = await mk(nm);
    let r = await h.call('surgery', 'surgSave', body(id, nm, m0, false)); ok(r.ok, tag + ': first session recorded ' + (m0 ? 'with' : 'without') + ' the mark', r);
    await refer(id); r = await h.call('surgery', 'surgSave', Object.assign(body(id, nm, true), { dupOk: 1 }));
    ok(r.ok && marks(id).length === 2 && marks(id)[1] === want, tag + ': a second session sent with the mark is recorded ' + (want === 1 ? 'with it' : 'without it'), { r, marks: marks(id) }) }
  /* a page opened before the count by plan part */
  for (const [act, m0] of [['surgEdit', true], ['surgFix', true], ['surgCounts', true], ['surgEdit', false]]) { const nm = 'بیمار صفحه‌ی قبلی ' + act + m0, id = await mk(nm), surg = () => h.sql(`select surg from plans where id='${id}'`)[0].surg;
    const q0 = body(id, nm, m0); if (act === 'surgCounts') q0.session.ucv = 1; let r = await h.call('surgery', 'surgSave', q0); ok(r.ok, 'older page, ' + act + ': session recorded', r); const s0 = surg(), x = JSON.parse(s0).sessions[0], q = body(id, nm, false); q.n = 1; q.seen = { s: [x.savedAt + '|'] };
    Object.assign(q, { uc: 1, hl: null, exact: 1, cnt: 1 }); r = await h.call(act === 'surgEdit' ? 'surgery' : 'manager', act, q);
    if (m0) ok(!r.ok && /صفحه را تازه کنید/.test(r.error) && surg() === s0, 'older page, ' + act + ' on a marked file: refused, nothing changed', r); else ok(r.ok, 'older page, ' + act + ' on a file recorded before: accepted as before', r) }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)) }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
