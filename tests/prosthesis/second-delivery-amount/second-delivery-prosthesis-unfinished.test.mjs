// second-delivery-prosthesis-unfinished.test.mjs (server): a second delivery with a typed amount while the prosthesis is not finished (one crown delivered,
// the other still open; the prosthesis part not paid yet). The typed amount is owed now once, under its own name; the prosthesis part still waits in
// full; paying the typed amount leaves nothing owed now. The payments fill what the plan owes now first, then the second delivery, then what waits.
// The file header, the reception badge and the consultant read the same answer. A plan confirmed before the rounding-gap rule keeps a small typed
// amount owed (the gap rule is about the plan's own amounts).
// Fails on the code where the typed amount was counted twice (as a surgery-part debt that does not exist and again under its own name) and the
// prosthesis part was understated by the same amount, and on the code where the typed amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id;
const T = id => Number(h.sql(`select total from plans where id='${id}'`)[0].total);
const P = id => JSON.parse(h.sql(`select pros from plans where id='${id}'`)[0].pros || '{}');
const D = id => JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data || '{}');
const names = L => (L || []).map(x => x.t + '=' + x.a).join(' + ');
const B = async (id, role = 'staff') => { const g = await h.call(role, 'get', { id }); return { total: g.bal.total, paid: g.bal.paid, rest: g.bal.rest, credit: g.bal.credit, d: g.owe.d, c: g.owe.c, why: names(g.owe.why), later: names(g.owe.later) } };
const badge = async id => ((await h.call('staff', 'queue', { ver: '', qh: '' })).rcmBal || {})[id] || null;
const sess = (id, x) => h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x));
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 'p', amount, by: 'م', note: '' }, sendId: uuid() });
const LATER = 'پارت پروتز — تا تحویل پروتز', REDEL = 'تحویل مجدد روکش نهایی', SURG = 'پارت جراحی';
// the surgery part of the plan (its share of the plan total), as every place reads it
const surgeryPart = id => { const p = D(id).parts, S = Number(p.S), Pp = Number(p.P); return Math.round(S * T(id) / (S + Pp)) };
// a patient who paid `short` less than the surgery part, surgery finished, discharged, impression taken, one of two crowns delivered (stage «تحویل»)
const oneCrownDelivered = async (name, short) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); const tk = h.tasks(id).find(t => t.kind === 'book'); await h.appt(id, name, 'surg', h.today(), tk.id);
  const S = surgeryPart(id);
  await h.must('consultant', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount: S - short, by: 'م', note: '' }, sendId: uuid() });
  if (short) await h.must('consultant', 'fx4Allow', { id, step: 'surg', reason: 'آزمون ارجاع', sendId: uuid() });
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' });
  const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); q.finish = true; await h.must('surgery', 'surgSave', q);
  const rx0 = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx0.items[0].id], by: 'منشی' });
  await h.call('staff', 'fxFile', { op: 'set', id, file: String(2000 + Math.floor(Math.random() * 7000)), by: 'منشی' }); if (short) await h.must('staff', 'fx4Allow', { id, step: 'dis', reason: 'آزمون ترخیص', sendId: uuid() });
  await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  const pt = { LR6: 'a', UR6: 'a' }; await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1);
  let r = await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } }); if (!r.ok) throw new Error('impression ' + J(r));
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' });
  await h.must('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  r = await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1 }); if (!r.ok || P(id).stage !== 'deliv' || P(id).ts.UR6 === 'done') throw new Error('partial delivery ' + J(r) + ' ' + J(P(id).ts));
  return id };
try {
  // ---- the surgery part paid, the prosthesis part waiting, one crown still open
  const A = await oneCrownDelivered('بیمار یک روکش مانده', 0), S = surgeryPart(A), Pp = T(A) - S, b0 = await B(A);
  ok(Pp > 0 && b0.rest === Pp && b0.d === 0 && b0.later === LATER + '=' + Pp, 'setup: nothing owed now, the prosthesis part waits until the delivery', b0);
  await h.travel(1); let r = await sess(A, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2000000 }); ok(r.ok === true && P(A).stage === 'deliv', 'a second delivery of the delivered crown with 2,000,000 is recorded; the prosthesis is not finished', r);
  const b1 = await B(A);
  ok(b1.total - b0.total === 2000000 && b1.rest === Pp + 2000000, 'the file total and the rest grow by 2,000,000', b1);
  ok(b1.d === 2000000 && b1.why === REDEL + '=2000000', 'owed now: the 2,000,000 once, named «تحویل مجدد روکش نهایی»', b1);
  ok(b1.later === LATER + '=' + Pp, 'the prosthesis part still waits in full', b1);
  { const g = await badge(A); ok(g && g.d === 2000000 && g.w === REDEL, 'the reception badge says the same', g) }
  { const c = await B(A, 'consultant'); ok(c.d === 2000000 && c.why === b1.why && c.later === b1.later, 'the consultant reads the same', c) }
  await pay(A, 2000000); const b2 = await B(A);
  ok(b2.d === 0 && b2.why === '' && b2.rest === Pp && b2.later === LATER + '=' + Pp && b2.c === 0, 'after the 2,000,000 is paid: nothing owed now, the prosthesis part waits in full', b2);
  { const g = await badge(A); ok(!g || !g.d, 'no debt badge any more', g) }
  // ---- a part payment leaves the rest of the typed amount owed
  await h.travel(1); r = await sess(A, { work: 'deliv2', pt: { LR6: 'a' }, amt: 1500000 }); await pay(A, 500000); const b3 = await B(A);
  ok(r.ok && b3.d === 1000000 && b3.why === REDEL + '=1000000' && b3.later === LATER + '=' + Pp && b3.rest === Pp + 1000000, 'a third delivery of 1,500,000 with 500,000 paid: 1,000,000 owed now', b3);
  // ---- a plan confirmed before the rounding-gap rule: the gap rule is about the plan's own amounts, a typed amount stays owed
  { const d = D(A); delete d.fx6b; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}' where id='${A}'`); const b4 = await B(A);
    ok(b4.d === 1000000 && b4.why === REDEL + '=1000000' && b4.later === LATER + '=' + Pp, 'on an earlier plan the 1,000,000 of the second delivery is still owed now', b4) }
  await pay(A, Pp + 1000000); { const b5 = await B(A); ok(b5.rest === 0 && b5.d === 0 && b5.c === 0 && b5.credit === 0 && b5.later === '', 'everything paid: nothing owed, nothing waiting, no credit', b5) }
  // ---- the surgery part 3,000,000 short: both debts are owed now, each once; the payments fill the surgery part first
  const C = await oneCrownDelivered('بیمار پارت جراحی ناقص', 3000000), Pc = T(C) - surgeryPart(C), c0 = await B(C);
  ok(c0.d === 3000000 && c0.why === SURG + '=3000000' && c0.later === LATER + '=' + Pc, 'setup: 3,000,000 of the surgery part is owed now', c0);
  await h.travel(1); r = await sess(C, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2000000 }); const c1 = await B(C);
  ok(r.ok && c1.d === 5000000 && c1.why === SURG + '=3000000 + ' + REDEL + '=2000000' && c1.later === LATER + '=' + Pc && c1.rest === Pc + 5000000, 'with the second delivery: 3,000,000 + 2,000,000 owed now', c1);
  await pay(C, 4000000); const c2 = await B(C);
  ok(c2.d === 1000000 && c2.why === REDEL + '=1000000' && c2.later === LATER + '=' + Pc && c2.rest === Pc + 1000000, 'after 4,000,000: the surgery part is paid, 1,000,000 of the second delivery is owed', c2);
} catch (e) { console.log('ERR', e.stack); bad++; }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); h.stop(); setTimeout(() => process.exit(bad ? 1 : 0), 300);
