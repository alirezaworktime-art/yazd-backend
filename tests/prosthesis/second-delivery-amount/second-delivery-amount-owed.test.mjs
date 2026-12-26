// second-delivery-amount-owed.test.mjs (server): the amount typed for «تحویل مجدد روکش نهایی» is owed in the patient's file, not only in the books
// (owner, 22 Aban 1405: record + optional amount; the sheet says an empty amount adds nothing to the patient's account). The file owes the typed amount
// the day it is recorded, the debt is named «تحویل مجدد روکش نهایی», the debtors list has it, and paying it leaves no credit. A second delivery without
// an amount and an in-plan step with an amount (for accounting only) add nothing. A second delivery recorded before this rule (a session without the
// mark) keeps the balance it had, and a session whose amount is owed is never dropped from the file's session list.
// Fails on the code where the typed amount reached account 1106 but never the file, so the payment for it stood as the patient's credit.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const B = async id => { const g = await h.call('staff', 'get', { id }); return { total: g.bal.total, paid: g.bal.paid, rest: g.bal.rest, credit: g.bal.credit, d: g.owe.d, c: g.owe.c, why: (g.owe.why || []).map(x => x.t + '=' + x.a).join(' + ') } };
const books = id => { const r = h.sql(`select coalesce(sum(l.dr),0) dr from fin_line l where l.live=1 and l.acc='1106' and l.party like '%${id}%'`)[0]; return Number(r.dr) };
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 'p', amount, by: 'م', note: 'تحویل مجدد' }, sendId: uuid() });
// a patient with the whole plan paid, surgery finished, discharged, crown delivered
const delivered = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: T(id), by: 'م', note: '' }, sendId: uuid() });
  await h.must('staff', 'toSurgery', { id });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); await h.call('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  const pt = { LR6: 'a', UR6: 'a' }; await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1);
  let r = await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); if (!r.ok) throw new Error('impression ' + J(r));
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' });
  r = await sess(id, Object.assign({ work: 'deliv', pt, noLabAck: 1 }, name.includes('مبلغ') ? { amt: 4000000 } : {})); if (!r.ok || P(id).stage !== 'done') throw new Error('delivery ' + J(r));
  return id };
try {
  const pt = { LR6: 'a', UR6: 'a' };
  // ---- the typed amount of a second delivery is owed in the file
  const A = await delivered('بیمار تحویل دوباره'); const b0 = await B(A), k0 = books(A);
  ok(b0.rest === 0 && b0.d === 0 && b0.c === 0, 'setup: the plan is paid in full after the first delivery', b0);
  await h.travel(1); let r = await sess(A, { work: 'deliv2', pt, amt: 2000000 }); ok(r.ok === true, 'second delivery with 2,000,000 is recorded', r);
  const b1 = await B(A);
  ok(books(A) - k0 === 2000000, 'the books charge the patient 2,000,000', books(A) - k0);
  ok(b1.total - b0.total === 2000000 && b1.rest === 2000000, 'the file owes the same 2,000,000', b1);
  ok(b1.d === 2000000 && b1.why === 'تحویل مجدد روکش نهایی=2000000', 'owed now, named «تحویل مجدد روکش نهایی»', b1);
  { const rep = await h.call('accountant', 'accReport', {}), x = (rep.debt || []).find(z => z.id === A); ok(x && x.rest === 2000000, 'the debtors list has the patient with 2,000,000', x || (rep.debt || []).length) }
  { const g = await h.call('consultant', 'get', { id: A }); ok(g.owe && g.owe.d === 2000000, 'the consultant sees the same debt', g.owe) }
  await pay(A, 2000000); const b2 = await B(A);
  ok(b2.rest === 0 && b2.credit === 0 && b2.c === 0 && b2.d === 0, 'after the 2,000,000 is paid: nothing owed and no credit', b2);
  // ---- no amount → nothing added; a part payment leaves the rest owed
  await h.travel(1); r = await sess(A, { work: 'deliv2', pt }); const b3 = await B(A); ok(r.ok && b3.total === b2.total && b3.rest === 0, 'a second delivery without an amount adds nothing', b3);
  await h.travel(1); r = await sess(A, { work: 'deliv2', pt, amt: 1500000 }); await pay(A, 500000); const b4 = await B(A);
  ok(b4.total - b0.total === 3500000 && b4.rest === 1000000 && b4.d === 1000000 && b4.why === 'تحویل مجدد روکش نهایی=1000000', 'a third delivery of 1,500,000 with 500,000 paid: 1,000,000 owed', b4);
  // ---- an in-plan step with an amount is for accounting only (the plan already holds its cost)
  const C = await delivered('بیمار مبلغ تحویل'); const c0 = await B(C);
  ok(P(C).sess.slice(-1)[0].amt === 4000000 && c0.total === T(C) && c0.rest === 0 && c0.d === 0, 'the first delivery with a typed 4,000,000 leaves the file at the plan total', c0);
  // ---- a second delivery recorded before this rule keeps the balance it had
  const O = await delivered('بیمار جلسه قدیمی'); await h.travel(1); r = await sess(O, { work: 'deliv2', pt, amt: 900000 });
  { const pr = P(O), s = pr.sess[pr.sess.length - 1]; ok(s.ty === 'deliv2' && s.amt === 900000 && s.ar === 1, 'a session recorded now carries the mark', s);
    delete s.ar; pr.lastSess = s; h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${O}'`);
    const o1 = await B(O); ok(o1.total === T(O) && o1.rest === 0 && o1.d === 0, 'a session without the mark (recorded earlier) adds nothing to the file', o1) }
  // ---- the owed session is kept when the file holds more than 60 sessions
  { const pr = P(A), n0 = pr.sess.length, fill = Array.from({ length: 70 }, (x, i) => ({ at: new Date(Date.now() + (h.off() * 864e5) + i * 1000).toISOString(), by: 'پزشک', work: 'other', res: '', note: 'یادداشت ' + i }));
    pr.sess = pr.sess.concat(fill); h.sql(`update plans set pros='${JSON.stringify(pr).replace(/'/g, "''")}' where id='${A}'`);
    await h.travel(1); r = await sess(A, { work: 'cem', cem: 'gc' }); const S = P(A).sess, b5 = await B(A);
    ok(r.ok && S.length < n0 + 71 && S.filter(s => s.ty === 'deliv2' && s.amt > 0).length === 2, 'older sessions are dropped, the two owed second deliveries stay', [S.length, S.filter(s => s.ty === 'deliv2').length]);
    ok(b5.total - b0.total === 3500000 && b5.rest === 1000000, 'the file still owes them', b5) }
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
