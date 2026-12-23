// finished-work-closes-visits.test.mjs — the prosthesis step that is over leaves no visit or task behind for reception, and no work is lost:
// delivery / repair / surgeon's examination recorded away from the booked visit; failure and pause with an overdue automatic visit; «بدون این دندان»;
// next step with the visit already booked; a held impression after the delivery; an undecided patient sent back to the consultant; a surgery session
// repeated after an interrupted answer. Run: node scripts/run-test.mjs <this file>
const A = await import(new URL('../../harness/audit/A.mjs', import.meta.url).href); const { uuid, REC } = A;
const h = await A.start(), OID = REC.queueAdd[0].req.id, by = 'پزشک آزمایشی'; let bad = 0;
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + String(JSON.stringify(x)).slice(0, 420))); if (!c) bad++; };
const part = async (t, f) => { console.log('--- ' + t); try { await f(); } catch (e) { console.log('ERR', e.message.slice(0, 300)); bad++; } };
const day = n => new Date(Date.now() + (h.off() + n) * 864e5 + 3.5 * 36e5).toISOString().slice(0, 10);
const sess = (id, name, teeth, o = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OID).join(id).split('رضا آزمایشی').join(name)); delete q.action;
  const m = Object.values(q.session.imp)[0]; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.session.imp = {}; teeth.forEach(t => { q.session.imp[t] = Object.assign(JSON.parse(JSON.stringify(m)), o.ht ? { ht: o.ht } : {}); }); if (q.session.s.imp) q.session.s.imp.sel = teeth.slice();
  if (q.session.s.ext) { q.session.s.ext.sel = []; q.session.st = {}; } q.sendId = uuid(); q.finish = o.finish !== false; q.session.last = q.finish ? 1 : 0; return q; };
const pay = (id, amount, p = 's') => h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: p, amount, by: 'م', note: '' }, sendId: uuid() });
const toSurg = async (id, n) => { await h.plan(id, n); await h.confirm(id, n, 'book'); await pay(id, 90000000); await h.appt(id, n, 'surg', h.today(), h.tasks(id).find(x => x.kind === 'book' && !x.done).id); await h.must('staff', 'toSurgery', { id }); };
const again = async (id, n) => { await h.appt(id, n, 'surg', h.today()); await h.must('staff', 'toSurgery', { id }); };
let fno = 3000;
const disch = async id => { const rx = await h.call('doctor', 'rxGet', {}), it = (rx.tpl && (rx.tpl.items || rx.tpl)[0]) || (rx.items || [])[0]; await h.call('staff', 'rxGive', { id, ids: [it && it.id] }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(++fno), by: 'م' }); await h.must('staff', 'discharge', { id, by: 'م' }); };
const open = (id, kind, info) => h.sql(`select id, kind, due, info, note from tasks where plan='${id}' and done=0`).filter(t => (!kind || t.kind === kind) && (info === undefined || t.info === info));
const set = (id, kind) => h.appts(id).filter(a => a.st === 'set' && (!kind || a.kind === kind)); const ap = id => h.sql(`select st, doc from appts where id='${id}'`)[0];
const pros = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || 'null'); const log = id => pros(id).log.map(x => x.note).join('\n');
const stage = (id, st) => h.must('doctor', 'prosSet', { id, stage: st, by, note: '' }), ps = (id, work, pt, o = {}) => h.call('doctor', 'prosSess', { id, work, pt, note: '', by, sendId: uuid(), noLabAck: 1, ...o });
const m61 = (id, op, o = {}) => h.call('doctor', 'm61', { id, op, by, sendId: uuid(), ...o }), act = (id, op, o = {}) => h.call('doctor', 'prosAct', { id, op, by, note: '', sendId: uuid(), ...o });
const answer = (aid, st) => h.must('staff', 'apptSet', { aid, st, by: 'م' });
/* an operated and discharged patient, days later */
const mk = async (n, teeth = ['UR6'], days = 0, o = {}) => { const id = await h.add(n); await toSurg(id, n); await pay(id, 300000000, 'p'); await h.must('surgery', 'surgSave', sess(id, n, teeth, o)); await disch(id); if (days) await h.travel(days); return id; };
const book = async (id, n, kind, d, task = '') => { await h.appt(id, n, kind, d, task); return h.sql(`select id from appts where plan='${id}' and kind='${kind}' and st='set' and day='${d}' and time<>''`)[0].id; };

await part('delivery', async () => {
  const n = 'تحویل زود', id = await mk(n); await stage(id, 'deliv'); await m61(id, 'next', { st: 'deliv', days: 6 });
  const v = await book(id, n, 'deliv', day(6)), t = await book(id, n, 'tryin', h.today()), c = await book(id, n, 'chkp', day(20));
  const r = await ps(id, 'deliv', { UR6: 'a' }); ok(r.ok && pros(id).stage === 'done', 'the crown is delivered before its visit', r);
  ok(ap(v).st === 'cancel' && !open(id, 'reno').length, 'its later visit is cancelled and no next-visit task stays', [ap(v), open(id)]);
  ok(ap(t).st === 'done' && ap(t).doc === by, 'the visit of today is done, by the doctor of the session', ap(t));
  ok(/نوبت .*دیگر لازم نبود و لغو شد/.test(log(id)), 'the cancelled visit is in the history', log(id).slice(-300));
  ok(ap(c).st === 'set' && open(id, 'recall').length === 1, 'a check-up made by hand and the recall stay', [ap(c), open(id)]);
});
await part('delivery beside a later implant', async () => {
  const n = 'دو کار', id = await mk(n, ['UR6'], 110); await stage(id, 'deliv'); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal' })); await disch(id);
  const L = () => open(id, 'impr').filter(t => t.info.includes('LR6')); const x = L()[0]; const p0 = pros(id);
  if (p0.stage !== 'deliv') await stage(id, 'deliv'); const r = await ps(id, 'deliv', { UR6: 'a' });
  ok(r.ok && L().length === 1 && set(id, 'impr').some(a => a.task === x.id), 'the impression and visit of the implant not delivered yet stay', [r, pros(id).stage, open(id), set(id)]);
});
/* the delivery names no teeth (reception answers the visit, or the stage is set by hand): the tooth that waits for its own impression is not part of it */
await part('delivery without teeth beside a tooth waiting for its impression', async () => {
  const kept = (id, k, t) => { const w = open(id, 'impr').filter(x => x.info.includes(k)); ok(w.length === 1 && set(id, 'impr').some(a => a.task === w[0].id), t, [open(id), h.appts(id)]); };
  { const n = 'بی‌نام ۱', id = await mk(n, ['UR6'], 110); await stage(id, 'deliv'); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal' })); await disch(id); if (pros(id).stage !== 'deliv') await stage(id, 'deliv');
    kept(id, 'LR6', 'the later implant waits for its impression'); const v = await book(id, n, 'deliv', h.today()); await h.must('staff', 'apptSet', { aid: v, st: 'done', by: 'م', noLabAck: 1 });
    ok(pros(id).stage === 'done', 'reception answers the delivery visit', pros(id).stage); kept(id, 'LR6', 'its impression task and visit stay'); }
  { const n = 'بی‌نام ۲', id = await mk(n, ['UR6'], 110); await stage(id, 'deliv'); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal' })); await disch(id); if (pros(id).stage !== 'deliv') await stage(id, 'deliv');
    await h.must('doctor', 'prosSet', { id, stage: 'done', by, note: '', noLabAck: 1 }); kept(id, 'LR6', 'the same when the stage is set to «تحویل شد»'); }
  { const n = 'بی‌نام ۳', id = await mk(n, ['UR6', 'LR6', 'UL6'], 110); await stage(id, 'deliv'); await m61(id, 'hold', { teeth: ['UR6'] }); await m61(id, 'dec', { dec: 'wo', removed: 1 }); await again(id, n); const q = sess(id, n, ['UR6'], { ht: 'heal' }); q.session.imp.UR6.rep = 1; await h.must('surgery', 'surgSave', q); await disch(id);
    if (pros(id).stage !== 'deliv') await stage(id, 'deliv'); kept(id, 'UR6', 'the re-implanted tooth waits for its impression'); const v = await book(id, n, 'deliv', h.today()); await h.must('staff', 'apptSet', { aid: v, st: 'done', by: 'م', noLabAck: 1 }); kept(id, 'UR6', 'and still waits after the other teeth are delivered'); }
  { const n = 'بی‌نام ۴', id = await mk(n, ['UR6'], 0, { ht: 'heal' }); await stage(id, 'deliv'); await h.must('doctor', 'prosSet', { id, stage: 'done', by, note: '', noLabAck: 1 }); ok(!open(id, 'impr').length, 'the only tooth, with an old open impression: closed by the delivery', open(id)); }
});
await part('a later implant past its impression', async () => {
  const n = 'دو کار ۲', id = await mk(n, ['UR6'], 110); await stage(id, 'impr'); await ps(id, 'impr', { UR6: 'a' }); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal' })); await disch(id); await h.travel(120);
  await stage(id, 'deliv'); await m61(id, 'ts', { ts: { UR6: 'deliv', LR6: 'tryin' } }); const v = await book(id, n, 'tryin', day(4)); let r = await ps(id, 'deliv', { UR6: 'a' });
  ok(r.ok && pros(id).stage === 'done' && ap(v).st === 'set', 'the first crown is delivered: the test visit of the other tooth stays', [r, ap(v)]);
  await h.travel(4); await answer(v, 'done'); const w = await book(id, n, 'deliv', day(7)); await m61(id, 'next', { st: 'tryin', days: 3 }); r = await ps(id, 'deliv', { LR6: 'a' });
  ok(r.ok && ap(w).st === 'cancel' && !open(id, 'reno').length && /دیگر لازم نبود و لغو شد/.test(log(id)), 'its own delivery, in a case already done, closes its visit and task', [r, ap(w), open(id)]);
});
await part('repair after the delivery', async () => {
  for (const op of ['rfix', 'rlab']) { const n = 'ترمیم ' + op, id = await mk(n); await stage(id, 'deliv'); await ps(id, 'deliv', { UR6: 'a' }); await h.must('doctor', 'prosAct', { id, op: 'repair', kind: 'screw', note: 'م', by, sendId: uuid() });
    const v = await book(id, n, 'rpr', day(4), open(id, 'repair')[0].id); const r = await act(id, op); ok(r.ok && ap(v).st === 'cancel' && !open(id, 'repair').length && !open(id, 'reno', 'rpr').length, op + ': the repair visit booked for later is cancelled', [r.error, ap(v), open(id)]); }
});
await part("the surgeon's examination", async () => {
  const n = 'معاینه', id = await mk(n, ['UR6', 'LR6']); await stage(id, 'impr'); const c0 = await book(id, n, 'chkp', day(9)); await m61(id, 'hold', { teeth: ['UR6'] });
  const v = await book(id, n, 'check', h.today(), open(id, 'reno', 'check')[0].id); let r = await m61(id, 'dec', { dec: 'ok' }); ok(r.ok && ap(v).st === 'done', 'examined on its day: the visit is done', [r, ap(v)]);
  await m61(id, 'hold', { teeth: ['UR6'] }); const w = await book(id, n, 'check', day(3), open(id, 'reno', 'check')[0].id); r = await m61(id, 'dec', { dec: 'ok' });
  ok(r.ok && ap(w).st === 'cancel' && !open(id, 'reno', 'check').length && ap(c0).st === 'set', 'examined earlier: the visit is cancelled, the other check-up stays', [ap(w), ap(c0), open(id)]);
});
for (const op of ['fail', 'pause']) await part(op + ' with an overdue automatic visit', async () => {
  const n = 'عقب‌افتاده ' + op, id = await mk(n, ['UR6'], 0, { ht: 'heal' }), t = open(id, 'impr')[0]; if (!t) throw new Error('no impression task'); await h.travel(Math.round((Date.parse(t.due) - Date.parse(h.today())) / 864e5) + 3);
  const v = set(id, 'impr')[0]; const hr = await book(id, n, 'tryin', day(5)); await h.travel(6); ok(v && v.day < h.today() && !v.time, 'the automatic visit is overdue', v);
  const r = await act(id, op, op === 'fail' ? { teeth: ['UR6'] } : { until: day(30) }); ok(r.ok && ap(v.id).st === 'cancel', 'it leaves the unanswered list', [r.error, ap(v.id)]);
  ok(ap(hr).st === 'set', 'a past visit booked for an hour still waits for the answer', ap(hr)); await answer(hr, 'noshow');
  ok(ap(hr).st === 'noshow' && !open(id, 'impr').length && !open(id, 'reno').length, 'answering «نیامد» opens no prosthesis task', open(id));
  if (op === 'pause') { const p = pros(id).pause; ok(!p.ca.includes(v.id), 'the past visit is not kept for the return', p); await act(id, 'resume'); ok(open(id, 'impr').length === 1 && open(id, 'reno', 'tryin').length === 1, '«ادامه‌ی درمان» brings back both works', open(id)); }
});
await part('«بدون این دندان»', async () => {
  const n = 'بدون دندان', id = await mk(n, ['UR6', 'LR6', 'UL6']); await stage(id, 'impr'); let r = await act(id, 'fail', { cont: 1, wo: 1, teeth: ['UR6'], removed: true });
  ok(r.ok && !open(id, 'book').length && pros(id).fails[0].wo === 1 && pros(id).fails[0].removed && !pros(id).fails[0].due, 'removed today: no re-implant booking', [r.error, open(id), pros(id).fails]); ok(!/کاشت دوباره/.test(log(id)), 'nor in the history');
  await m61(id, 'hold', { teeth: ['LR6'] }); r = await m61(id, 'dec', { dec: 'wo', removed: true }); ok(r.ok && !open(id, 'book').length && pros(id).fails[1].wo === 1, "the same by the surgeon's decision", [r, open(id)]);
  const id2 = await mk(n + ' ۲', ['UR6', 'LR6']); await stage(id2, 'impr'); await act(id2, 'fail', { cont: 1, wo: 1, teeth: ['UR6'], removed: false }); ok(open(id2, 'pfail').length === 1, 'not removed yet: the removal task stays'); r = await act(id2, 'reimp', { teeth: ['UR6'] });
  ok(r.ok && !open(id2, 'pfail').length && !open(id2, 'book').length, 'removed later: no re-implant booking', [r.error, open(id2)]);
  const id3 = await mk(n + ' ۳', ['UR6', 'LR6']); await stage(id3, 'impr'); await act(id3, 'fail', { cont: 1, teeth: ['UR6'], removed: true, months: 3 }); ok(open(id3, 'book', 'reimp').length === 1, 'a failure without that choice is still booked again');
});
await part('next step with the visit already booked', async () => {
  const n = 'نوبت موجود', id = await mk(n); await stage(id, 'deliv'); const v = await book(id, n, 'deliv', day(5)); let r = await m61(id, 'next', { st: 'deliv', day: day(3) });
  ok(r.ok && r.has === day(5) && !open(id, 'reno').length && ap(v).st === 'set', 'the visit covers the date: no second task', [r, open(id)]);
  r = await m61(id, 'next', { st: 'deliv', day: day(14) }); const t = open(id, 'reno', 'deliv'); ok(r.has === day(5) && t.length === 1 && /از قبل دارد؛ جابه‌جا شود/.test(t[0].note), 'the doctor wants it later: the task names the visit to move', [r, t]);
  r = await m61(id, 'next', { st: 'tryin', day: day(2) }); ok(!r.has && open(id, 'reno', 'tryin').length === 1 && !open(id, 'reno', 'deliv').length, 'another kind of visit covers nothing', [r, open(id)]);
});
await part('next impression beside the booked impression of a later implant', async () => {
  const n = 'دو قالب', id = await mk(n, ['UR6'], 110); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal' })); await disch(id);
  const v = await book(id, n, 'impr', day(90), open(id, 'impr').find(t => t.info === 'LR6').id); await stage(id, 'impr'); const r = await m61(id, 'next', { st: 'impr', days: 14 });
  ok(r.ok && !r.has && open(id, 'reno', 'impr').length === 1 && ap(v).st === 'set', "the other tooth's visit does not stand for this one", [r, open(id)]);
});
await part('held impression', async () => {
  const run = async (n, deliver) => { const id = await mk(n, ['UR6'], 60, { ht: 'heal' }); await again(id, n); await h.must('surgery', 'surgSave', sess(id, n, ['LR6'], { ht: 'heal', finish: false })); if (!h.sql(`select v from kv where k='m53impr:${id}'`).length) throw new Error('not held');
    await h.travel(100); if (deliver) { await stage(id, 'deliv'); const r = await ps(id, 'deliv', { UR6: 'a', LR6: 'a' }); if (!r.ok || pros(id).stage !== 'done') throw new Error('deliv ' + JSON.stringify([r, pros(id).stage])); } await h.must('staff', 'surgStop', { id, note: 'ادامه نمی‌دهد', by: 'م', sendId: uuid() }); return id; };
  let id = await run('نگه‌داشته', true); ok(!open(id, 'impr').length && !set(id, 'impr').length, 'all teeth delivered: the stop brings no impression back', [open(id), set(id)]);
  id = await run('نگه‌داشته ۲', false); ok(open(id, 'impr').some(t => t.info.includes('UR6')), 'nothing delivered: it comes back', open(id));
});
await part('undecided patient sent to the consultant again', async () => {
  const n = 'مردد', id = await h.add(n); await h.plan(id, n); const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d._v = d.updatedAt;
  await h.must('consultant', 'undecided', { record: { id, data: d, name: n, nid: d.h.nid, status: 'draft', total: 1 }, reason: 'money', note: '', sendId: uuid() }); const c = open(id).filter(t => /^fol/.test(t.kind)).length; await h.plan(id, n);
  ok(c > 0 && !open(id).some(t => /^fol/.test(t.kind)), 'the follow-up calls close', [c, open(id)]);
});
await part('surgery session repeated after an interrupted answer', async () => {
  const pend = q => h.sql(`update kv set v='{"pending":1}', t=0 where k='sid:surgSave:${q.sendId}'`), S = id => JSON.parse(h.sql(`select surg from plans where id='${id}'`)[0].surg), row = id => JSON.stringify(h.sql(`select surg, settle, queue from plans where id='${id}'`)[0]);
  const n = 'قطع سرور', id = await h.add(n); await toSurg(id, n); const q = sess(id, n, ['UR6']), r0 = await h.must('surgery', 'surgSave', q), a = row(id), T = h.tasks(id).length, mv = h.sql(`select count(*) c from inv_moves where ref='${id}'`)[0].c; pend(q); await h.travel(1);
  let r = await h.call('surgery', 'surgSave', q); ok(r.ok && r.n === r0.n && r.finished === true && r.settle === r0.settle, 'a recorded last session answers as recorded', r); ok(row(id) === a && h.tasks(id).length === T && h.sql(`select count(*) c from inv_moves where ref='${id}'`)[0].c === mv, 'nothing is recorded twice', [T, h.tasks(id).length]);
  const m = 'قطع سرور ۲', j = await mk(m, ['UR6'], 60, { ht: 'heal' }); await again(j, m); const t0 = open(j, 'impr')[0], p = sess(j, m, ['LR6'], { ht: 'heal', finish: false }); await h.must('surgery', 'surgSave', p); pend(p); const held = h.sql(`select v from kv where k='m53impr:${j}'`)[0].v;
  h.sql(`delete from kv where k='m53impr:${j}'`); h.sql(`insert into tasks (id,plan,name,phone,kind,due,done,doneAt,note,by,created,info) values ('${uuid()}','${j}','${m}','','impr','${t0.due}',0,'','','','${new Date().toISOString()}','UR6')`);
  r = await h.call('surgery', 'surgSave', p); ok(r.ok && r.finished === false && S(j).sessions.length === 2, 'the same for a session that is not the last', r); ok(!open(j, 'impr').some(t => t.info.includes('UR6')) && h.sql(`select v from kv where k='m53impr:${j}'`).length === 1, 'the part the interruption left out (the held impression) is done', [held, open(j)]);
  const e = await h.call('surgery', 'surgSave', sess(j, m, ['UL6'])); ok(e.ok === false, 'another session of a patient who is not in the surgery list is still refused', e);
});
await part('the last surgery session sent again days later', async () => {
  const n = 'ارسال دیر', id = await h.add(n); await toSurg(id, n); const q = sess(id, n, ['UR6']); await h.must('surgery', 'surgSave', q); await disch(id); await h.travel(2);
  await h.must('staff', 'apptSave', { appt: { plan: id, name: n, phone: '09131234567', day: day(10), time: '09:00', dur: '60', kind: 'surg', doc: 'د', note: '', by: 'م', onl: '0' }, aid: '', task: '', force: 1, sendId: uuid() }); const v = set(id, 'surg')[0].id;
  for (const cut of [1, 0]) { if (cut) h.sql(`update kv set v='{"pending":1}', t=0 where k='sid:surgSave:${q.sendId}'`); const r = await h.call('surgery', 'surgSave', q); ok(r.ok && ap(v).st === 'set', 'a surgery visit booked since stays' + (cut ? ' (interrupted answer)' : ''), [r, ap(v)]); }
});
const errs = h.log().split('\n').filter(l => /TypeError|ReferenceError|SQLITE/i.test(l)); ok(!errs.length, 'no server errors', errs.slice(0, 3));
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
