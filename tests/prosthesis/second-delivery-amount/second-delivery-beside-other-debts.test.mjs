// second-delivery-beside-other-debts.test.mjs (server + the page's own functions, no browser): the file owes something that is of neither part of the plan, it
// is all paid, and then a second delivery of 2,000,000 is recorded and not paid. The money that paid the other debt does not pay the second delivery: it is
// owed now, on the badge and in the sheet «تعیین تکلیف مالی». For
// - a paper course whose rest was paid later as an ordinary payment,
// - a plan written lower after the surgery that the patient has not accepted again: the accepted total is still owed,
// - a plan written higher that the patient has not accepted yet: the second delivery is all that is owed,
// - a service outside the plan paid by a cheque that is not cashed yet; and while that service is not paid, the money that comes for the second delivery is of it.
// Fails on the code where that money counted as money above the whole plan, and on 2.5.0, where the amount never reached the file.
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
let no = 1000; const pay = (id, amount, part, kind = 'cash') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind, pos: '', acct: '', part, amount, by: 'م', note: '', ...(kind === 'chq' ? { due: h.today(), bank: 'ملی', no: String(++no) } : {}) }, sendId: uuid() });
const sess = async (id, x) => { const r = await h.call('surgery', 'prosSess', Object.assign({ id, result: '', note: '', by: 'پزشک', sendId: uuid() }, x)); if (!r.ok) throw new Error(x.work + ' ' + J(r)) };
const again = id => sess(id, { work: 'deliv2', pt: { LR6: 'a' }, amt: 2 * M });
const surgery = id => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return q };
let seq = 0; const file = async (term, before, start) => { const name = 'بیمار ' + (++seq), id = start ? await start(name) : await h.add(name); if (!start) await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]); for (const [a, p, k] of before) await pay(id, a, p, k);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3500 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.travel(1); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1); return id };
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), w = x => (x || []).map(y => y.k + ' ' + y.a / M).join();
  return { rest: g.bal.rest / M, now: g.owe.d / M, why: w(g.owe.why), later: w(g.owe.later), badge: (((q.rcmBal || {})[id] || {}).d || 0) / M, sheet: sheet(g) } };
const day = n => new Date(Date.parse(h.today()) + n * 864e5).toISOString().slice(0, 10), doc = 'دکتر نمونه';
// a paper course of 20,000,000 with 14,000,000 paid on paper; the next day the new plan
const paper = async name => { const T = ['LR6', 'UR6'], id = (await h.must('staff', 'fxArc', { id: '', by: 'منشی', ackDup: 1, ackFile: 1, arc: { v6: 1, name, phone: '0913' + String(1000000 + Math.floor(Math.random() * 8999999)), nid: '', age: '40', city: 'یزد', doc, pfile: '', disc: {}, settled: false, rem: '', open: false,
  lines: [{ id: 'l' + uuid().slice(0, 10), k: 'imp', day: day(-200), doc, teeth: T, n: 2, price: 10 * M, imp: Object.fromEntries(T.map(t => [t, { b: 'Root', d: '4', l: '10' }])) }], pays: [{ id: 'p' + uuid().slice(0, 12), amount: 14 * M, day: day(-195), meth: 'cash', note: '' }] } })).id; await h.travel(1); return id };
const outside = async (id, price) => { const svc = h.sql("select id from fin_svc where cat='o' limit 1")[0].id, payee = h.sql("select id from fin_payee where kind='doctor' limit 1")[0].id; await h.must('accountant', 'finInvSave', { by: 'حسابدار', inv: { day: h.today(), plan: id, lines: [{ svc, payee, qty: 1, price }], fr: [], discC: 0, discD: 0, parts: 0, pays: [], note: '' }, sendId: uuid() }); await h.travel(1) };
// the consultant saves the plan with another total: it waits for the patient, the accepted total stays
const rewrite = async (id, total, t) => { const d = (await h.must('consultant', 'get', { id })).data; d._v = String(d.updatedAt || ''); d.updatedAt = new Date(Date.now() + h.off() * 864e5).toISOString(); d.s.ext = { ...(d.s.ext || {}), sel: ['LL6'].concat((d.s.ext || {}).sel || []) };
  await h.must('consultant', 'save', { record: { id, name: 'بیمار ' + seq, nid: '', total, data: d }, sendId: uuid() }); const o = h.sql(`select total, data from plans where id='${id}'`)[0], D = JSON.parse(o.data); ok(Number(o.total) === total && Number(D.ctot) === ALL && !!D.fx4chg, t + ': written, 51,000,000 is still the accepted total', [o.total, D.ctot, D.fx4chg]) };
const asked = (b, t) => ok(b.rest === 2 && b.now === 2 && b.why === 'redel 2' && !b.later && b.badge === 2 && b.sheet.s === 0 && b.sheet.p === 2, t + ': the second delivery is owed now, everywhere', b);
const paid = async (id, t, rest = 0) => { await pay(id, 2 * M, 'p'); const c = await see(id); ok(c.rest === rest && c.now === 0 && c.badge === 0, t + ': 2,000,000 paid, nothing is owed now', c) };
const plan = [[S, 's'], [P, 'p']], cheques = plan.map(x => [...x, 'chq']);
try {
  for (const term of ['cash', 'seventy', 'option3']) {
    { const t = term + ', a paper course paid later', id = await file(term, [...plan, [6 * M, 's']], paper), a = await see(id); await again(id); ok(a.rest === 0 && a.now === 0, t + ': all paid', a); asked(await see(id), t); await paid(id, t) }
    for (const total of [40 * M, 60 * M]) { const t = term + ', a plan of ' + total / M + ',000,000 not accepted yet', id = await file(term, plan); await again(id); await rewrite(id, total, t); asked(await see(id), t); await paid(id, t) }
    { const t = term + ', an outside service paid by cheque', id = await file(term, cheques); await outside(id, 3 * M); const a = await see(id); await pay(id, 3 * M, 's', 'chq'); const b = await see(id); await again(id); ok(a.rest === 3 && b.rest === 0, t + ': 3,000,000 of it, then nothing', [a, b]); asked(await see(id), t); await paid(id, t) }
    { const t = term + ', an outside service not paid', id = await file(term, cheques); await outside(id, 3 * M); const a = await see(id); await again(id); const b = await see(id); ok(a.rest === 3 && a.now === 0 && b.rest === 5 && b.now === 2 && b.why === 'redel 2' && b.later === a.later, t + ': 2,000,000 now beside it', [a, b]); await paid(id, t, 3) }
  }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
