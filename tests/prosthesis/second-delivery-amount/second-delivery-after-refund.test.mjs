// second-delivery-after-refund.test.mjs (server + the page's own functions, no browser): the patient paid 5,000,000 above the plan and got it back, then the
// surgery cost rises by 3,000,000 and a second delivery of 2,000,000 is recorded. The money is asked for once, each amount by its own name: the settlement
// list, the form and the file ask for 3,000,000 of the surgery, never for the second delivery under that name, and 3,000,000 on the surgery part settle it.
// However the money was divided over the parts. The difference itself is the one of a file that never received the 5,000,000 (twin): with 70% agreed in cash and
// the money on the prosthesis part, the agreed cash and the difference are there and the 3,000,000 are the rest of the surgery part of the plan.
// Fails on the code where a refund let the unpaid second delivery into the surgery difference (5,000,000), and on 2.5.0, where it never reached the file.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { FE } from '../../harness/frontend-dir.mjs';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, S = 30 * M, P = 21 * M, ALL = S + P, pt = { LR6: 'a', UR6: 'a' };
const page = vm.createContext({ console, paymentSheet: null, __onReady() { }, formatNumber: String }); vm.runInContext(fs.readFileSync(path.join(FE, 'src/app/scripts/finance/registered-payments-deduction.js'), 'utf8'), page);
// what the sheet «تعیین تکلیف مالی» asks for each part after the surgery
const sheet = g => { page.g = g; return JSON.parse(vm.runInContext(`paymentSheet = { after: 1, _j: g, _o: { need: { s: ${S}, p: ${P} } } }; paymentSheet.reg = registeredByPart(g); JSON.stringify({ s: partStillOwed('s') / 1e6, p: partStillOwed('p') / 1e6 })`, page)) };
const TERMS = { cash: { opt: '1', cs: '100', cp: '100' }, seventy: { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' }, option3: { opt: '3', pct: 70 } };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const again = id => sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M });
const surgery = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return q };
const correct = (id, diff) => h.must('manager', 'surgFix', { ...surgery(id), n: 1, actual: ALL + diff, planned: ALL, prs: P, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() });
const refund = async (id, amount) => { await h.must('accountant', 'fx4Refund', { id, amount, note: 'اضافه پرداخت', sendId: uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}' and st='open'`)[0].id, method: 'cash' }) };
let seq = 0; const file = async (term, before, back) => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]); for (const [a, p] of before) await pay(id, a, p); if (back) await refund(id, back);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3500 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.travel(1); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1); return id };
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), l = (q.settle || []).find(x => x.id === id), w = x => (x || []).map(y => y.k + ' ' + y.a / M).join();
  return { rest: g.bal.rest / M, now: g.owe.d / M, why: w(g.owe.why), later: w(g.owe.later), due: (g.bal.part.due || 0) / M, badge: (((q.rcmBal || {})[id] || {}).d || 0) / M, list: l ? (l.due === undefined ? l.diff : l.due) / M : 0, state: h.sql(`select settle from plans where id='${id}'`)[0].settle, sheet: sheet(g) } };
const settle = (id, amount) => h.call('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount }], by: 'م' });
try {
  for (const term of ['cash', 'seventy', 'option3']) for (const [before, kept, agreed] of [[[[56 * M, 'p']], [[51 * M, 'p']], 0], [[[25 * M, 's'], [31 * M, 'p']], [[25 * M, 's'], [26 * M, 'p']], 0], [[[30 * M, 's'], [26 * M, 'p']], [[30 * M, 's'], [21 * M, 'p']], 3], [[[56 * M, 's']], [[51 * M, 's']], 3]]) {
    const t = term + ', ' + before.map(([a, p]) => a / M + ' on ' + p).join(' + '), id = await file(term, before, 5 * M), z = await see(id); await correct(id, 3 * M); const a = await see(id); await again(id); const b = await see(id);
    const twin = await file(term, kept, 0); await correct(twin, 3 * M); const w = await see(twin); ok(J(a) === J(w) && w.due === (term === 'cash' ? 3 : agreed), t + ': the same as a file that never received the 5,000,000', [a, w]);
    ok(z.rest === 0 && a.rest === 3 && a.now === 3 && b.rest === 5 && b.now === 5 && b.why === a.why + ',redel 2' && !b.later && b.due === a.due && b.list === a.list && b.badge === 5 && b.sheet.s === 3 && b.sheet.p === 2, t + ': 3,000,000 of the surgery and 2,000,000 of the second delivery', [z, a, b]);
    const x = await settle(id, 5 * M); await pay(id, 3 * M, 's'); const c = await see(id), y = await settle(id, 2 * M);
    ok(!x.ok && c.state === 'done' && c.due === 0 && c.list === 0 && c.rest === 2 && c.now === 2 && c.why === 'redel 2' && !y.ok, t + ': 3,000,000 paid settles the surgery; the form does not take the second delivery', [x, c, y]);
    await pay(id, 2 * M, 'p'); const d = await see(id); ok(d.rest === 0 && d.now === 0 && !d.later && d.sheet.s === 0 && d.sheet.p === 0, t + ': the second delivery paid too, nothing is owed', d);
  }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
