// type-change-after-surgery.test.mjs (server): «فقط پایه ایمپلنت» chosen after surgery sessions — the crowns leave the cost of the sessions with the prosthesis
//  part of the plan, once: the file costs the surgery work done. Finished, settled, not finished and then stopped, done exactly as planned; back to «کامل» brings
//  the crowns of the implants placed back (priced by the page on the stored sessions); a page that does not send them is refused; a session saved without
//  its prosthesis share and a file without sessions are as before.
// Run: WORKER=<bundle> node type-change-after-surgery.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 600);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id, T = 51 * M, S = 30 * M, P = 21 * M;
const row = id => { const o = h.sql(`select total, data, surg, settle from plans where id='${id}'`)[0]; return { total: o.total, settle: o.settle || '', d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}') } };
const bal = async id => (await h.must('staff', 'get', { id })).bal;
const type = (id, iOnly, amounts) => { const { d } = row(id), x = d.h; return h.call('staff', 'queueUpdate', { id, dupOk: 1, patient: { name: x.name, nid: x.nid, date: x.date, phone: x.phone, age: x.age, asst: x.asst, city: x.city, ref: x.ref, note: '', med: d.med, pOnly: 0, oOnly: 0, iOnly }, type: amounts }) };
/* every patient a national id of its own (the recorded plan carries one) */
let no = 512345670; const ownNid = id => { const d = String(++no).split('').map(Number), r = d.reduce((a, x, i) => a + x * (10 - i), 0) % 11, n = d.join('') + (r < 2 ? r : 11 - r); h.sql(`update plans set nid='${n}', data=json_set(data,'$.h.nid','${n}') where id='${id}'`) };
/* a plan of two implants with crowns, 10,000,000 paid; the session has one of them (15,000,000 + its crown 10,500,000) unless told otherwise */
const mk = async (name, sess = {}, finish = true, iOnly = 0) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); ownNid(id); if (iOnly) await type(id, 1); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: 10 * M, by: 'م', note: '' }, sendId: uuid() }); await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid();
  await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, finish, actual: 25.5 * M, planned: iOnly ? S : T, prs: 10.5 * M }, sess)); return id };
const back = (n, d, prs) => ({ parts: { S, P }, surg: { n, d, prs } });
try {
  let id = await mk('بیمار اول'), r = await type(id, 1), o = row(id), b = await bal(id);
  ok(r.ok && o.total === S && b.total === 15 * M && b.rest === 5 * M && b.credit === 0, 'surgery finished with one implant, then «فقط پایه»: the file costs 15,000,000, 5,000,000 is owed', { r, b });
  ok(o.settle === 'pending' && o.sg.diff === -15 * M && !Number(o.sg.settledDiff), 'the surgery cost difference waiting for its settlement is of the new plan: -15,000,000', o.sg);
  r = await type(id, 0, back(1, 9 * M, 9 * M)); o = row(id); b = await bal(id); ok(r.ok && o.total === T && b.total === 25.5 * M && b.rest === 15.5 * M && o.sg.prs === 10.5 * M && o.sg.diff === -25.5 * M, 'back to «کامل»: the crown that was taken out comes back as it was, 25,500,000', { r, b, sg: o.sg });

  id = await mk('بیمار دوم'); await h.must('staff', 'settleDone', { id, mode: 'reduce', by: 'منشی' }); ok(row(id).settle === 'done', 'settled before the change', row(id).settle);
  await type(id, 1); o = row(id); b = await bal(id); ok(o.settle === 'done' && o.sg.diff === o.sg.settledDiff && b.total === 15 * M && b.credit === 0, 'a settled difference stays settled; 15,000,000, no credit', { settle: o.settle, diff: o.sg.diff, settled: o.sg.settledDiff, b });

  id = await mk('بیمار سوم', {}, false); await type(id, 1); b = await bal(id); ok(b.total === S && b.rest === 20 * M, 'surgery not finished: the plan of the implants, 30,000,000', b);
  r = await h.call('staff', 'surgStop', { id, by: 'منشی' }); ok(/^EX1\|5000000\|/.test(r.error || ''), 'the patient does not go on: 5,000,000 is owed for the work done', r);
  await h.must('staff', 'surgStop', { id, by: 'منشی', ex1: { mode: 'collect', due: h.today(), note: 'آزمون' } }); b = await bal(id); ok(b.total === 15 * M && b.rest === 5 * M && b.credit === 0, 'stopped: 15,000,000, no credit', b);

  id = await mk('بیمار چهارم', { actual: T, prs: P }); await type(id, 1); b = await bal(id); ok(b.total === S && b.diff === 0, 'work done as planned: the surgery part', b);
  r = await type(id, 0, { parts: { S, P } }); b = await bal(id); o = row(id); ok(r.ok && b.total === T && o.sg.prs === P && o.sg.diff === 0, 'and back: the whole plan, no difference', { r, b, sg: o.sg });

  /* agreed and operated as «فقط پایه», made complete later: the crowns were never in the sessions */
  id = await mk('بیمار ششم', { actual: 15 * M, prs: 0 }, true, 1); b = await bal(id); ok(row(id).total === S && b.total === 15 * M, 'operated as «فقط پایه» with one implant of two', b);
  r = await type(id, 0, { parts: { S, P } }); ok(!r.ok && row(id).total === S, 'made complete by a page that does not price the sessions: refused, nothing changed', r);
  r = await type(id, 0, back(2, 10.5 * M, 10.5 * M)); ok(!r.ok && row(id).total === S, 'priced on another number of sessions: refused', r);
  r = await type(id, 0, back(1, 10.5 * M, 10.5 * M)); b = await bal(id); o = row(id); ok(r.ok && o.total === T && b.total === 25.5 * M && b.rest === 15.5 * M && o.sg.prs === 10.5 * M, 'made complete: the crown of the implant placed is added, 25,500,000', { r, b });

  /* the balance was forgiven when the patient stopped, or in the settlement: the crowns that leave the file take what was forgiven of them along; it is never a credit */
  const log = id => (row(id).sg.wvLog || []).reduce((s, x) => s + x.a, 0), voucher = async id => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(l.cr-l.dr),0) a from fin_line l join fin_doc d on d.id=l.doc where l.live=1 and l.acc='1106' and l.party='p:${id}' and d.src='wvr'`)[0].a) };
  id = await mk('بیمار هفتم', {}, false); r = await h.call('staff', 'surgStop', { id, by: 'منشی' }); ok(/^EX1\|15500000\|/.test(r.error || ''), 'the patient does not go on: 15,500,000 with the crown', r);
  await h.must('staff', 'surgStop', { id, by: 'منشی', ex1: { mode: 'waive', note: 'آزمون' } }); b = await bal(id); ok(b.rest === 0 && row(id).sg.waived === 15.5 * M, 'forgiven: nothing is owed', b); ok(await voucher(id) === 15.5 * M, '  in the books', await voucher(id));
  await type(id, 1); b = await bal(id); o = row(id); ok(b.total === 10 * M && b.rest === 0 && b.credit === 0 && o.sg.waived === 5 * M && log(id) === 5 * M, 'then «فقط پایه»: 5,000,000 of the 15,000,000 is forgiven, no credit', { b, w: o.sg.waived, log: o.sg.wvLog });
  ok(await voucher(id) === 5 * M, '  the books too', await voucher(id)); ok(h.sql(`select count(*) n from events where plan='${id}' and title='مبلغ بخشیده‌شده با اصلاح جراحی کم شد'`)[0].n === 1, '  the history says it');
  await type(id, 0, back(1, 10.5 * M, 10.5 * M)); b = await bal(id); ok(b.total === 20.5 * M && b.rest === 10.5 * M && b.credit === 0, '  the crown again: it is owed again', b);

  id = await mk('بیمار هشتم', { actual: 57 * M, prs: 25 * M }); await h.must('consultant', 'settleDone', { id, pays: [], waive: { amount: 6 * M, note: 'آزمون' }, by: 'م' }); b = await bal(id); ok(b.total === T && b.rest === 41 * M, 'a difference of 6,000,000 (4,000,000 of it crowns) forgiven in the settlement', b);
  await type(id, 1); b = await bal(id); o = row(id); ok(b.total === S && b.rest === 20 * M && o.sg.waived === 2 * M && log(id) === 2 * M && o.settle === 'done', 'then «فقط پایه»: only what was forgiven of the implants stays', { b, w: o.sg.waived, s: o.settle });

  id = await mk('بیمار پنجم', { prs: undefined }); r = await type(id, 1); o = row(id); ok(r.ok && o.total === S && o.sg.actual === 25.5 * M && o.sg.planned === T, 'a session saved without the prosthesis share: its record is left alone', o.sg);
  const e = h.sql(`select detail from events where kind='planType' order by at limit 1`)[0]; ok(/هزینه‌ی جراحی انجام‌شده از 25500000 به 15000000/.test(e.detail), 'the history says what the surgery cost was and is', e);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
