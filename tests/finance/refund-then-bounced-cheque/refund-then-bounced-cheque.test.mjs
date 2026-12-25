// refund-then-bounced-cheque.test.mjs (server): the patient paid with a cheque above the cost, got the 5,000,000 above it back, and then the cheque bounced:
// 5,000,000 more was given back than was received. What the file and the badge call owed now is what the payment gate asks for (the surgery part and those
// 5,000,000), only the prosthesis part itself waits, and paying that amount leaves nothing owed now. After the surgery (all in cash) and before it (option 3).
// Fails on the code where the 5,000,000 were shown with the prosthesis part, «not owed now»: the gate asked for 35,000,000 and the file for 30,000,000.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 600) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, S = 30 * M, P = 21 * M, ALL = S + P;
const TERMS = { cash: { opt: '1', cs: '100', cp: '100' }, option3: { opt: '3', pct: 70 } };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), w = x => (x || []).reduce((s, y) => s + y.a, 0) / M; return { rest: g.bal.rest / M, now: g.owe.d / M, named: w(g.owe.why), later: w(g.owe.later), badge: (((q.rcmBal || {})[id] || {}).d || 0) / M } };
// a cheque of 56,000,000 cashed and 5,000,000 paid back; returns what makes the cheque bounce
const file = async (name, term) => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]);
  await h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'chq', pos: '', acct: '', part: 's', amount: ALL + 5 * M, due: h.today(), bank: 'ملی', no: '12345', by: 'م', note: '' }, sendId: uuid() }); const pid = h.sql(`select id from pays where plan='${id}' and kind='chq'`)[0].id; await h.must('accountant', 'paySet', { pid, st: 'ok' });
  await h.must('accountant', 'fx4Refund', { id, amount: 5 * M, note: 'اضافه پرداخت', sendId: uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}'`)[0].id, method: 'cash' });
  return { id, bounce: () => h.must('accountant', 'paySet', { pid, st: 'bounce', note: 'برگشت', rfAck: 1 }) } };
const pay = (id, amount) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '' }, sendId: uuid() });
const asked = r => Number((/ACK\|(\d+)\|/.exec(r.error || '') || [])[1] || 0) / M;
try {
  { const { id, bounce } = await file('بیمار بعد از جراحی', 'cash'); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; q.session.at = new Date().toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
    const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: '3999', by: 'منشی' }); await bounce();
    const a = await see(id), r = await h.call('staff', 'discharge', { id, by: 'منشی' }); ok(a.rest === 56 && a.now === 35 && a.named === 35 && a.badge === 35 && a.later === 21 && asked(r) === 35, 'after the surgery: the file, the badge and the discharge ask for 35,000,000, the prosthesis part of 21,000,000 waits', [a, r]);
    await pay(id, 35 * M); const b = await see(id), r2 = await h.call('staff', 'discharge', { id, by: 'منشی' }); ok(b.now === 0 && b.rest === 21 && b.later === 21 && r2.ok, '35,000,000 paid: nothing is owed now and the patient is discharged', [b, r2]) }
  { const { id, bounce } = await file('بیمار پیش از جراحی', 'option3'); await bounce(); const r = await h.call('consultant', 'toSurgery', { id }), a0 = asked(r); await h.must('consultant', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const a = await see(id);
    ok(a0 === 26 && a.now === 26 && a.badge === 26 && a.rest === 56 && a.later === 30, 'option 3, the day of the surgery: 70% of the surgery part and the 5,000,000, as the gate asks', [r, a]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
