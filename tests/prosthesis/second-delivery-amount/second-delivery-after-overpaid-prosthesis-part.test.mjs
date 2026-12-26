// second-delivery-after-overpaid-prosthesis-part.test.mjs (server + the page's own functions, no browser): more was registered on the prosthesis part than
// it costs (the whole plan, or the rest of the surgery part with it), then a second delivery is recorded and not paid. The money above the prosthesis part
// stays money of the surgery part: the file, the badge, the settlement list, the settlement form and the sheet ask for the second delivery once and never
// as a surgery difference. So too when a correction moves cost from the prosthesis part to the surgery part.
// Fails on the code where the unpaid second delivery took that money away from the surgery part, and on the code where it never reached the file.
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
const correct = (id, diff, prs = P) => h.must('manager', 'surgFix', { ...surgery(id), n: 1, actual: ALL + diff, planned: ALL, prs, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() });
let seq = 0; const file = async (term, before, after, done) => { const name = 'بیمار ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, TERMS[term]); for (const [a, p] of before) await pay(id, a, p);
  await h.must('staff', 'toSurgery', { id, payAck: 'آزمون ارجاع' }); const q = surgery(id); q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); await h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL, planned: ALL, prs: P }));
  const rx = (await h.call('doctor', 'rxGet', {})).tpl; await h.call('staff', 'rxGive', { id, ids: [rx.items[0].id], by: 'منشی' }); await h.call('staff', 'fxFile', { op: 'set', id, file: String(3500 + seq), by: 'منشی' }); await h.must('staff', 'discharge', { id, by: 'منشی', payAck: 'آزمون ترخیص' });
  await h.travel(1); for (const [a, p] of after) await pay(id, a, p); await h.must('surgery', 'prosMap', { id, map: pt, note: '', by: 'پزشک' }); await h.travel(1); await sess(id, { work: 'impr', pt, imp: { meth: 'open', shade: 'A2', abut: '', ret: 'پیچی' } });
  await h.travel(1); await h.must('surgery', 'prosSet', { id, stage: 'deliv', by: 'پزشک', note: 'آزمون' }); await h.call('staff', 'fx4Allow', { id, step: 'deliv', reason: 'آزمون تحویل', sendId: uuid() });
  await sess(id, { work: 'deliv', pt: done ? pt : { LR6: 'a' }, noLabAck: 1, payAck: 'آزمون' }); await h.travel(1); return id };
const see = async id => { const g = await h.must('staff', 'get', { id }), q = await h.must('staff', 'queue', { ver: '', qh: '' }), l = (q.settle || []).find(x => x.id === id), w = x => (x || []).map(y => y.k + ' ' + y.a / M).join();
  return { rest: g.bal.rest / M, now: g.owe.d / M, why: w(g.owe.why), later: w(g.owe.later), due: (g.bal.part.due || 0) / M, badge: (((q.rcmBal || {})[id] || {}).d || 0) / M, list: l ? (l.due === undefined ? l.diff : l.due) / M : 0, state: h.sql(`select settle from plans where id='${id}'`)[0].settle, sheet: sheet(g) } };
const settle = (id, amount) => h.call('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount }], by: 'م' });
try {
  for (const [term, before, after] of [['cash', [[ALL, 'p']], []], ['cash', [[25 * M, 's'], [26 * M, 'p']], []], ['seventy', [[21 * M, 's']], [[30 * M, 'p']]], ['option3', [[21 * M, 's']], [[30 * M, 'p']]]]) for (const done of [false, true]) {
    const t = `${term}, ${before.concat(after).map(([a, p]) => a / M + ' on ' + p).join(' + ')}, ${done ? 'finished' : 'unfinished'}`;
    // the surgery difference open: the same figures as before the second delivery, which is owed beside it
    const id = await file(term, before, after, done), z = await see(id); await correct(id, 3 * M); const a = await see(id); await again(id); const b = await see(id);
    ok(z.rest === 0 && a.rest === 3 && a.now === 3 && b.rest === 5 && b.now === 5 && b.why === a.why + ',redel 2' && b.later === a.later && b.due === a.due && b.list === a.list && b.badge === 5 && b.sheet.s === 3 && b.sheet.p === 2, t + ': 3,000,000 of the surgery as before, 2,000,000 of the second delivery beside it', [z, a, b]);
    const x = await settle(id, 5 * M); await pay(id, 3 * M, 's'); const c = await see(id), y = await settle(id, 2 * M);
    ok(!x.ok && c.state === 'done' && c.list === 0 && c.due === 0 && c.rest === 2 && c.now === 2 && c.why === 'redel 2' && !c.later && c.badge === 2 && !y.ok && c.sheet.s === 0 && c.sheet.p === 2, t + ': 3,000,000 paid settles the surgery; the form does not take the second delivery as a surgery difference', [x, c, y]);
    await pay(id, 2 * M, 'p'); const d = await see(id); ok(d.rest === 0 && d.now === 0 && !d.later && d.sheet.s === 0 && d.sheet.p === 0, t + ': the second delivery paid too, nothing is owed', d);
  }
  // ---- no surgery difference at all
  { const id = await file('cash', [[ALL, 'p']], [], false); await again(id); const a = await see(id); ok(a.now === 2 && a.why === 'redel 2' && !a.later && a.due === 0 && a.sheet.s === 0 && a.sheet.p === 2, 'no surgery difference: only the second delivery', a) }
  // ---- after the second delivery a correction makes the surgery 4,000,000 dearer and the prosthesis 1,000,000 cheaper
  for (const term of ['cash', 'seventy', 'option3']) { const plain = await file(term, [[S, 's'], [P, 'p']], [], true), id = await file(term, [[S, 's'], [P, 'p']], [], true); await again(id); for (const i of [plain, id]) await correct(i, 3 * M, P - M); const a = await see(plain), b = await see(id);
    ok(a.rest === 3 && a.due === 3 && b.rest === 5 && b.due === 3 && b.list === a.list && b.why === a.why + ',redel 2', term + ': cost moved from the prosthesis part to the surgery part: 3,000,000 of the surgery and 2,000,000 of the second delivery', [a, b]) }
} catch (e) { console.log('ERR', e.stack); bad++; }
await h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
