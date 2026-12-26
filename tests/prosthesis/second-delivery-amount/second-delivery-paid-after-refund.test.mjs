// second-delivery-paid-after-refund.test.mjs (server): money above the plan was paid back and then a cheque of the file bounced, so a part of the plan waits.
// A second delivery is recorded and paid. The refund is taken off the money that was there before, not off what paid the second delivery: nothing is owed now
// and what waits stays as it was. With the prosthesis part short after the surgery, and with the surgery part short between two surgery sessions.
// Fails on the code where a refund was taken off the first payments of the file, or off the money of the second delivery, and on 2.5.0, where the amount never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, S = 30 * M, P = 21 * M, ALL = S + P, pt = { LR6: 'a', UR6: 'a' };
const TERMS = { cash: { opt: '1', cs: '100', cp: '100' }, seventy: { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' }, option3: { opt: '3', pct: 70 } };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
const pay = (id, amount, part, kind = 'cash') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind, pos: '', acct: '', part, amount, by: 'م', note: '', ...(kind === 'chq' ? { due: h.today(), bank: 'ملی', no: '12345' } : {}) }, sendId: uuid() });
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const again = id => sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M });
const surgery = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return q };
// a cheque of the file is cashed, 3,000,000 above the plan is paid back, and later the cheque bounces
const refund = async id => { const pid = h.sql(`select id from pays where plan='${id}' and kind='chq'`)[0].id; await h.must('accountant', 'paySet', { pid, st: 'ok' }); await h.must('accountant', 'fx4Refund', { id, amount: 3 * M, note: 'اضافه پرداخت', sendId: uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}'`)[0].id, method: 'cash' }); return () => h.must('accountant', 'paySet', { pid, st: 'bounce', note: 'برگشت', rfAck: 1 }) };
let seq = 0; const file = async (term, before, cost) => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]); for (const [a, p, k] of before) await pay(id, a, p, k); const bounce = await refund(id);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: !cost, actual: cost ? cost + P : ALL, planned: ALL, prs: P, ...(cost ? { last: 0, session: { ...q.session, last: 0 } } : {}) })); await bounce();
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3500 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.travel(1); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1); return id };
const see = async id => { const g = await h.must('staff', 'get', { id }), w = x => (x || []).map(y => y.k + ' ' + y.a / M).join(); return { rest: g.bal.rest / M, now: g.owe.d / M, why: w(g.owe.why), later: w(g.owe.later) } };
try {
  for (const term of ['cash', 'seventy', 'option3']) for (const part of ['s', 'p']) for (const [what, before, cost, rest, later] of [['the prosthesis part is short', [[S, 's'], [19 * M, 'p'], [5 * M, 'p', 'chq']], 0, 5, 'pros 5'], ['the surgery part is short between two sessions', [[S, 's'], [24 * M, 's', 'chq']], 10 * M, 24, 'next 3,pros 21']]) {
    const t = [term, what, 'paid on ' + part].join(', '), id = await file(term, before, cost), a = await see(id); await again(id); const b = await see(id); await pay(id, 2 * M, part); const c = await see(id);
    ok(a.rest === rest && a.now === 0 && a.later === later && b.now === 2 && b.why === 'redel 2' && b.later === later, t + ': the second delivery is owed now, ' + later + ' waits', [a, b]);
    ok(c.rest === rest && c.now === 0 && c.later === later, t + ': paid, nothing is owed now and the same waits', c);
  }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
