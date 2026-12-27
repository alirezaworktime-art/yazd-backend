// finished-surgery-debt.test.mjs (server): a surgery finished with fewer implants than the plan — the patient owes now the surgery work done, and the
//  prosthesis of the implants placed later; the discharge gate, the patient file and reception's card and badge all say so. The balance itself
//  does not move. Payment option 3 («٪ نقد») never asks for more than the work done. Kept as before: work done as planned, more work than the plan,
//  sessions saved without the prosthesis share, an earlier plan's rounding.
// Run: WORKER=<bundle> node finished-surgery-debt.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = x => JSON.stringify(x).slice(0, 500);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(), OLD = REC.queueAdd[0].req.id;
const row = id => { const o = h.sql(`select total, data, surg from plans where id='${id}'`)[0]; return { total: o.total, d: JSON.parse(o.data), sg: JSON.parse(o.surg || '{}') } };
const setData = (id, f, total) => { const d = row(id).d; f(d); h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${total} where id='${id}'`) };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const surg = async (id, name, o) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date().toISOString(); Object.assign(q.session, { hlr: 1, hl: 0 }) /* no healing charged */; q.sendId = uuid(); return h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, cnt: 2, dupOk: 1, finish: true }, o)) };
let no = 91000; const ready = (await h.call('doctor', 'rxGet', {})).tpl.items[0].id;
/* a plan of three implants with their crowns: 45,000,000 surgery + 31,500,000 prosthesis; a session with one of them: 15,000,000 + its crown 10,500,000 */
const S = 45 * M, P = 31.5 * M, T = S + P, ONE = { actual: 25.5 * M, planned: T, prs: 10.5 * M };
const mk = async (name, { opt = '1', paid = 0, exact = 1, sess = ONE, parts = { S, P } }) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book');
  await h.appt(id, name, 'surg', h.today(), h.tasks(id).find(t => t.kind === 'book').id);
  setData(id, d => { d.pay = Object.assign({}, d.pay, { opt, n1: opt === '3' ? '' : '3', n3: '', cs: '', cp: '', cash: '', rcv: '' }); if (exact) d.pay.exact = 1; else delete d.pay.exact; d.parts = parts; d.fx6b = 1 }, T);
  if (paid) await pay(id, paid); await h.must('manager', 'fx4Allow', { id, step: 'surg', reason: 'آزمون' }); await h.must('staff', 'toSurgery', { id }); await surg(id, name, sess); return id };
const look = async id => { h.sql(`update plans set data=json_set(data,'$.h.file','${no++}') where id='${id}'`); await h.must('staff', 'rxGive', { id, ids: [ready], by: 'منشی' });
  const g = await h.must('staff', 'get', { id }), dis = await h.call('staff', 'discharge', { id }), Q = await h.must('staff', 'queue', { ver: '', qh: '' });
  return { now: g.owe.d, later: (g.owe.later || []).reduce((a, x) => a + x.a, 0), rest: g.bal.rest, dis: dis.ok ? 0 : Number((/ACK\|(\d+)/.exec(dis.error) || [])[1]), badge: ((Q.rcmBal || {})[id] || {}).d || 0 } };
try {
  let r = await look(await mk('بیمار اول', {}));
  ok(r.rest === 25.5 * M, 'balance: one implant with its crown, 25,500,000', r);
  ok(r.now === 15 * M && r.later === 10.5 * M, 'nothing paid: 15,000,000 of surgery work now, the crown (10,500,000) later', r);
  ok(r.dis === 15 * M && r.badge === 15 * M, 'discharge and reception badge ask for the same 15,000,000', r);
  r = await look(await mk('بیمار دوم', { paid: 13.5 * M }));
  ok(r.now === 1.5 * M && r.later === 10.5 * M && r.dis === 1.5 * M, '13,500,000 paid: 1,500,000 now, the crown later', r);
  r = await look(await mk('بیمار سوم', { paid: 15 * M })); ok(r.now === 0 && r.later === 10.5 * M && r.dis === 0, 'the surgery work paid: nothing now, discharged, the crown later', r);
  r = await look(await mk('بیمار چهارم', { opt: '3' })); ok(r.now === 15 * M && r.dis === 15 * M, 'option 3, nothing paid: the work done, not 70% of the whole surgery part', r);
  r = await look(await mk('بیمار پنجم', { opt: '3', paid: 20 * M })); ok(r.now === 0 && r.dis === 0 && r.later === 5.5 * M, 'option 3, more paid than the work done: no question at the discharge', r);
  /* as before */
  r = await look(await mk('بیمار ششم', { sess: { actual: T, planned: T, prs: P } })); ok(r.now === S && r.later === P && r.dis === S, 'work done as planned: the surgery part now, the prosthesis part later', r);
  r = await look(await mk('بیمار هفتم', { sess: { actual: T + 5 * M, planned: T, prs: P } })); ok(r.now === S + 5 * M && r.later === P, 'more surgery work than the plan is added to what is owed now', r);
  r = await look(await mk('بیمار هشتم', { sess: { actual: 25.5 * M, planned: T } })); ok(r.now === 0 && r.later === 25.5 * M, 'a session without the prosthesis share: as before', r);
  r = await look(await mk('بیمار نهم', { exact: 0, sess: { actual: T, planned: T, prs: P - 400000 } })); ok(r.now === S && r.later === P, 'an earlier, rounded plan: a small gap in the prosthesis share is its rounding', r);
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
