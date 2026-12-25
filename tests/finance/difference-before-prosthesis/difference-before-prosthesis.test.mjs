// difference-before-prosthesis.test.mjs (server): the «مغایرت» mark after the surgery and before any prosthesis visit is of the surgery part only — the end of the
//  surgery opens the prosthesis record by itself, which is no visit. From the first prosthesis visit (or a stage past the impression set by hand) it is the whole rest.
//  With fewer implants than the plan it is what is left of the surgery work done.
// Run: WORKER=<bundle> node difference-before-prosthesis.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 500);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const row = id => { const o = h.sql(`select total, data, surg, pros from plans where id='${id}'`)[0]; return { total: o.total, d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}'), pros: JSON.parse(o.pros || 'null') } };
const mark = async id => ((await h.must('staff', 'queue', { ver: '', qh: '' })).m12 || {})[id] || 0;
const pay = (id, amount, note = '') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note }, sendId: uuid() });
/* the surgery part (30,000,000 of 51,000,000) is received in full but for `short`; 2,000,000 of it is money of a difference (its note) */
const mk = async (name, short, sess) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  await pay(id, 28 * M - short); await pay(id, 2 * M, 'چک (مغایرت)'); await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid();
  await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, finish: true }, sess)); return id };
const T = 51 * M, DONE = { actual: T, planned: T, prs: 21 * M };
try {
  const a = await mk('بیمار اول', 0, DONE), o = row(a);
  ok(o.total === T && o.pros && o.pros.stage && (o.pros.log || []).length > 0 && !(o.pros.sess || []).length, 'the end of the surgery opened the prosthesis record, no visit yet', o.pros);
  ok(await mark(a) === 0, 'surgery part received, no prosthesis visit: no «مغایرت»', await mark(a));
  const b = await mk('بیمار دوم', 0, { actual: T + M, planned: T, prs: 21 * M }); ok(await mark(b) === M, 'surgery 1,000,000 dearer than the plan: 1,000,000', await mark(b));
  const c = await mk('بیمار سوم', 20 * M, { actual: 25.5 * M, planned: T, prs: 10.5 * M }); ok(await mark(c) === 5 * M, 'one implant of two, 10,000,000 received: 5,000,000 left of the surgery work (15,000,000)', await mark(c));
  /* only a prosthesis: no surgery part to measure on */
  const e = await h.add('بیمار چهارم'); await h.plan(e, 'بیمار چهارم'); await h.confirm(e, 'بیمار چهارم', 'book'); await pay(e, 2 * M, 'چک (مغایرت)');
  h.sql(`update plans set data=json_set(data,'$.parts',json('{"S":0,"P":${T}}')), pros='${JSON.stringify({ stage: 'impr', log: [{ k: 'impr', at: new Date().toISOString() }] })}' where id='${e}'`); ok(await mark(e) === 49 * M, 'a plan of only a prosthesis: the whole rest, 49,000,000', await mark(e));
  /* the first visit */
  await h.appt(a, 'بیمار اول', 'impr', h.today(), '', '11:20'); const aid = h.appts(a).slice(-1)[0].id; await h.call('staff', 'apptRef', { aid, op: 'set', id: a, by: 'منشی' });
  const v = await h.call('surgery', 'prosSess', { id: a, aid, work: 'impr', result: '', note: '', by: 'پزشک', sendId: uuid(), ty: 'impr', pt: { UR6: 'a', LR6: 'a' }, sameDay: 1, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' }, lid: uuid(), due: h.today(), order: Object.assign(JSON.parse(JSON.stringify(REC.prosSess[0].req.order)), { for: 'tryin' }) });
  ok(v.ok && await mark(a) === 21 * M, 'after the first prosthesis visit: the whole rest, 21,000,000', { v, m: await mark(a) });
  /* set by hand */
  const s = await h.call('surgery', 'prosSet', { id: b, stage: 'tryin', by: 'پزشک' }); ok(s.ok && await mark(b) === 22 * M, 'a stage past the impression set by hand: the whole rest, 22,000,000', { s, m: await mark(b) });
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
