// plan-changed-while-sheet-open.test.mjs (server): the surgery amount of a session is worked out by the page with the plan its sheet was opened with; the page says which plan
// that was (seen.v, the plan's version). When reception moved the payment to full cash or back, or the plan was agreed again meanwhile, a page that can count again (rc) is told
// so and nothing is recorded: a new session, the edit of today's session and the correction of a recorded one. The amount counted with the plan of now is then taken and the
// file costs what its plan says. A typed uncovery count of an open patient file is refused the same way. A page that does not send the plan's version works as before.
// Run: WORKER=<bundle> node plan-changed-while-sheet-open.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 700))); if (!c) bad++; };
const h = await start(), OLD = REC.queueAdd[0].req.id, D = P => Math.round(P.parts.S * 5 / 100) /* the cash discount, to the toman */, AGAIN = /^جلسه‌های قبلی این بیمار در این فاصله اصلاح شده است/;
const row = id => { const p = h.sql(`select total, settle, queue, data, surg from plans where id='${id}'`)[0], d = JSON.parse(p.data); return { T: Number(p.total), settle: p.settle || '', queue: p.queue, v: d.updatedAt, parts: d.parts, sg: JSON.parse(p.surg || '{}') }; };
const marks = id => (row(id).sg.sessions || []).map(x => (x.savedAt || '') + '|' + ((x.edited || {}).at || ''));
const pre = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, nm, 'surg', h.today(), tk.id);
  let r = await h.call('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); if (!r.ok) { await h.call('staff', 'q9Allow', { id, reason: 'آزمون', sendId: uuid() }); r = await h.must('staff', 'toSurgery', { id, payAck: 'آزمون آزمون' }); } return id; };
const session = (id, x) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); return Object.assign(q, { sendId: uuid(), finish: true, pm: 1, cnt: 1, exact: 2, rc: 1, seen: { s: [], v: row(id).v } }, x); };
/* the amounts as a page sends them for the surgery done as planned, with the plan it holds */
const amounts = (P, cq) => ({ actual: P.T, planned: P.T, prs: P.parts.P, cq });
const cash = id => { const P = row(id); return h.must('staff', 'm50PayMode', { id, mode: 'cash', total: P.T - D(P), parts: { S: P.parts.S, P: P.parts.P }, by: 'منشی' }); };
const back = (id, P) => h.must('staff', 'm50PayMode', { id, mode: 'plan', total: P.T, parts: P.parts, by: 'منشی' });
try {
  await h.call('accountant', 'finSync', {});
  { const id = await pre('بیمار نقدی کامل'), P0 = row(id), stale = session(id, amounts(P0, 0)); await cash(id); const P1 = row(id);
    ok(P1.T === P0.T - D(P0) && P1.v !== P0.v, 'full cash given while the surgery sheet is open: a lower plan total, a new version of the plan', { P0, P1 });
    const r = await h.call('surgery', 'surgSave', stale), z = row(id);
    ok(!r.ok && AGAIN.test(r.error || '') && !(z.sg.sessions || []).length && z.queue === 'surgery', 'a new session counted with the plan before: the page is told to count again, nothing is recorded', { r, n: (z.sg.sessions || []).length });
    const r2 = await h.call('surgery', 'surgSave', Object.assign({}, stale, amounts(P1, 5), { seen: { s: [], v: P1.v } })), y = row(id);
    ok(r2.ok && y.sg.sessions.length === 1 && y.sg.actual === P1.T && y.sg.diff === 0 && !y.settle, 'counted with the plan of now: the same session is recorded, as planned costs the plan total, no difference to settle', { r2, actual: y.sg.actual, T: P1.T, settle: y.settle }); }
  { const id = await pre('بیمار برگشت به طرح'), P0 = row(id); await cash(id); const P1 = row(id), stale = session(id, amounts(P1, 5)); await back(id, P0);
    const r = await h.call('surgery', 'surgSave', stale), r2 = await h.call('surgery', 'surgSave', Object.assign({}, stale, amounts(row(id), 0), { seen: { s: [], v: row(id).v } })), y = row(id);
    ok(!r.ok && AGAIN.test(r.error || '') && r2.ok && y.sg.actual === P0.T && y.sg.diff === 0, 'the other way round, back to the consultant\'s terms: counted again, the full plan total', { r, r2, actual: y.sg.actual, T: P0.T }); }
  { const id = await pre('بیمار ویرایش همان روز'), P0 = row(id); await cash(id); const P1 = row(id); await h.must('surgery', 'surgSave', session(id, amounts(P1, 5)));
    const ses = row(id).sg.sessions[0], q = { id, n: 1, session: ses, finish: true, pm: 1, cnt: 1, exact: 2, rc: 1, brand: 'ko', seen: { s: marks(id), v: P1.v }, sendId: uuid(), ...amounts(P1, 5) }; await back(id, P0); const was = JSON.stringify(row(id).sg);
    const r = await h.call('surgery', 'surgEdit', q);
    ok(!r.ok && AGAIN.test(r.error || '') && JSON.stringify(row(id).sg) === was, 'the edit of today\'s session counted with the plan before: told to count again, the recorded session stays', { r });
    const r2 = await h.call('surgery', 'surgEdit', Object.assign({}, q, amounts(P0, 0), { rc: undefined })), y = row(id); /* the page counts once more and sends without rc (recordCorrectedSession) */
    ok(r2.ok && y.sg.sessions.length === 1 && y.sg.actual === P0.T && y.sg.diff === 0 && !y.settle, 'the edit counted again: the plan total of now, no difference', { r2, actual: y.sg.actual, T: P0.T, settle: y.settle }); }
  { const id = await pre('بیمار اصلاح جلسه'), P0 = row(id); await cash(id); const P1 = row(id), q0 = session(id, amounts(P1, 5)); q0.session.ucv = 1; await h.must('surgery', 'surgSave', q0);
    const ses = row(id).sg.sessions[0], q = { id, n: 1, session: ses, cnt: 1, exact: 2, rc: 1, seen: { a: P1.T, s: marks(id), v: P1.v }, sendId: uuid(), actual: P1.T - 1000000, prs: P1.parts.P, by: 'مدیر' }; await back(id, P0); const was = JSON.stringify(row(id).sg);
    const r = await h.call('manager', 'surgFix', q), r1 = await h.call('manager', 'surgCounts', { id, n: 1, uc: 0, delta: -1, exact: 2, seen: { a: P1.T, s: marks(id), v: P1.v }, by: 'مدیر', sendId: uuid() });
    ok(!r.ok && AGAIN.test(r.error || '') && JSON.stringify(row(id).sg) === was, 'the manager\'s correction counted with the plan before: told to count again, the recorded amount stays', { r });
    ok(!r1.ok && /طرح یا شیوه‌ی پرداخت/.test(r1.error || '') && JSON.stringify(row(id).sg) === was, 'an uncovery count typed in a patient file opened before the change: refused, nothing moves', { r1 });
    const r2 = await h.call('manager', 'surgFix', Object.assign({}, q, { actual: P1.T - 500000, rc: undefined }));
    ok(r2.ok && row(id).sg.actual === P1.T - 500000, 'the correction counted again is recorded', { r2, actual: row(id).sg.actual }); }
  { const id = await pre('بیمار صفحه‌ی قدیمی'), P0 = row(id), q = session(id, amounts(P0, 0)); delete q.seen.v; await cash(id); const r = await h.call('surgery', 'surgSave', q);
    ok(r.ok && row(id).sg.actual === P0.T, 'a page that does not say which plan it read: recorded as before', { r }); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 700)); }
await h.stop?.(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
