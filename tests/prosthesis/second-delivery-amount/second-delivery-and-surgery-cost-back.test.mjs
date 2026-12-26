// second-delivery-and-surgery-cost-back.test.mjs (server + the page's own functions, no browser): the whole plan (surgery 30,000,000 + prosthesis 21,000,000) is
// paid, the surgery cost 10,000,000 less and that credit was given back, by a refund or to another file. A second delivery of 2,000,000 is recorded and paid or
// not, then a correction brings the surgery back to the plan. The 10,000,000 that were given back are owed again, all of them, under the name of the surgery; what
// paid the second delivery does not pay them, on whichever part it was registered, and an unpaid second delivery is asked for beside them. The header, the badge,
// the settlement list, the sheet and the discharge say the same. The same with a service outside the plan that was paid: the discharge does not count its money for the surgery.
// Fails on the code where the time of a refund was not read, or where the money of the second delivery or of the outside service stood for the surgery, and on 2.5.0.
import { start, uuid, REC } from '../../harness/audit/A.mjs';
import { FE } from '../../harness/frontend-dir.mjs';
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
let bad = 0; const J = (x, n = 700) => JSON.stringify(x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++ };
const h = await start(); const OLD = REC.queueAdd[0].req.id, M = 1e6, S = 30 * M, P = 21 * M, ALL = S + P, pt = { LR6: 'a', UR6: 'a' };
const page = vm.createContext({ console, paymentSheet: null, __onReady() { }, formatNumber: String }); vm.runInContext(fs.readFileSync(path.join(FE, 'src/app/scripts/finance/registered-payments-deduction.js'), 'utf8'), page);
// what the sheet «تعیین تکلیف مالی» asks for each part after the surgery
const sheet = g => { page.g = g; return JSON.parse(vm.runInContext(`paymentSheet = { after: 1, _j: g, _o: { need: { s: ${S}, p: ${P} } } }; paymentSheet.reg = registeredByPart(g); JSON.stringify({ s: partStillOwed('s') / 1e6, p: partStillOwed('p') / 1e6 })`, page)) };
const terms = id => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { opt: '1', cs: '100', cp: '100', cash: '', n1: '', n3: '', disc: '0', c3: '' }); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`) };
const pay = (id, amount, part) => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const again = id => sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M });
const surgery = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return q };
const correct = (id, diff) => h.must('manager', 'surgFix', { ...surgery(id), n: 1, actual: ALL + diff, planned: ALL, prs: P, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() });
const newFile = async name => { const id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id); return id };
const giveBack = async (id, way) => { if (way === 'refund') { await h.must('accountant', 'fx4Refund', { id, amount: 10 * M, note: 'اضافه پرداخت', sendId: uuid() }); await h.must('accountant', 'refundPay', { rid: h.sql(`select id from refunds where plan='${id}' and st='open'`)[0].id, method: 'cash' }) }
  else await h.must('staff', 'creditMove', { from: id, to: await newFile('بیمار دیگر ' + seq), amount: 10 * M, mid: 'move' + uuid().replace(/-/g, '').slice(0, 12), note: 'خانواده', by: 'م' }) };
const outside = async id => { const svc = h.sql("select id from fin_svc where cat='o' limit 1")[0].id, payee = h.sql("select id from fin_payee where kind='doctor' limit 1")[0].id; await h.must('accountant', 'finInvSave', { by: 'حسابدار', inv: { day: h.today(), plan: id, lines: [{ svc, payee, qty: 1, price: 3 * M }], fr: [], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, sendId: uuid() }); await pay(id, 3 * M, 's') };
// the surgery 10,000,000 cheaper than the plan, settled for later, and the credit given back
let seq = 0; const file = async (way, other) => { const id = await newFile('بیمار ' + (++seq)); await pay(id, S, 's'); await pay(id, P, 'p');
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL - 10 * M, planned: ALL, prs: P }));
  if (other) await outside(id); await h.must('staff', 'settleDone', { id, pays: [], by: 'م' }); await giveBack(id, way); await h.travel(1); return id };
const visits = async id => { const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3500 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.travel(1); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1) };
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), l = (q.settle || []).find(x => x.id === id), w = x => (x || []).map(y => y.k + ' ' + y.a / M).join();
  return { rest: g.bal.rest / M, now: g.owe.d / M, why: w(g.owe.why), later: w(g.owe.later), due: (g.bal.part.due || 0) / M, badge: (((q.rcmBal || {})[id] || {}).d || 0) / M, list: l ? (l.due === undefined ? l.diff : l.due) / M : 0, sheet: sheet(g), inner: Object.keys(g.bal).filter(k => /^(held|sesPaidS|besideParts|prosAhead)/.test(k)).join() } };
// the surgery owes s now, the second delivery p beside it, and nothing waits
const asks = (x, s, p) => x.rest === s + p && x.now === s + p && !x.later && x.due === s && x.list === s && x.badge === s + p && x.sheet.s === s && x.sheet.p === p && (p ? /redel 2$/.test(x.why) : !/redel/.test(x.why)) && !x.inner;
try {
  for (const way of ['refund', 'to another file']) for (const paidOn of ['s', 'p', '', 'before']) {
    const t = way + ', the second delivery ' + (paidOn === 'before' ? 'paid before the credit was given back' : paidOn ? 'paid on part ' + paidOn : 'not paid'), id = await (async () => {
      if (paidOn !== 'before') { const id = await file(way); await visits(id); await again(id); if (paidOn) await pay(id, 2 * M, paidOn); return id }
      const id = await newFile('بیمار ' + (++seq)); await pay(id, S, 's'); await pay(id, P, 'p'); await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
      await visits(id); await again(id); await pay(id, 2 * M, 's'); await h.travel(1); await correct(id, -10 * M); await h.must('staff', 'settleDone', { id, pays: [], by: 'م' }); await giveBack(id, way); await h.travel(1); return id })();
    const open = paidOn ? 0 : 2, a = await see(id); ok(a.rest === open && a.now === open && a.why === (open ? 'redel 2' : ''), t + ': ' + (open ? 'only the second delivery is owed' : 'nothing is owed'), a);
    await correct(id, 0); const b = await see(id); ok(asks(b, 10, open), t + ': the surgery costs what the plan said again, 10,000,000 of it are owed', b);
    if (open) { await pay(id, 2 * M, 'p'); const c = await see(id); ok(asks(c, 10, 0), t + ': 2,000,000 paid on the prosthesis part are of the second delivery', c) }
    await pay(id, 4 * M, 's'); const c = await see(id); ok(asks(c, 6, 0), t + ': 4,000,000 paid, 6,000,000 are left', c);
    await pay(id, 6 * M, 's'); const d = await see(id); ok(asks(d, 0, 0) && h.sql(`select settle from plans where id='${id}'`)[0].settle === 'done', t + ': all paid, the difference is settled', d);
  }
  /* a service outside the plan, paid: its money is not of the surgery for the header, the badge and the discharge */
  for (const way of ['refund', 'to another file']) for (const other of [false, true]) {
    const id = await file(way, other), t = way + (other ? ', with a paid service outside the plan' : ''); await correct(id, 0); const a = await see(id), r = await h.call('staff', 'discharge', { id, by: 'منشی' });
    const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(7500 + seq), by: 'منشی' }); const z = await h.call('staff', 'discharge', { id, by: 'منشی' });
    ok(a.rest === 10 && a.now === 10 && a.badge === 10 && !a.later && (other || asks(a, 10, 0)) && !r.ok && !z.ok && /^ACK\|10000000/.test(z.error || ''), t + ': the discharge asks for the same 10,000,000', [a, r, z]);
  }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
