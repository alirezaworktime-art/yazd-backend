// payments-after-surgery.test.mjs (server): after the surgery of a plan with 70% or more agreed in cash (surgery part 25,300,000: cash 18,000,000, rest 7,300,000): what each payment of the sheet is for — the difference of the work done or the rest of the plan — and that a later correction of the session keeps it
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/agreed-cash-referral/payments-after-surgery.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(); const OLD = REC.queueAdd[0].req.id, S = 25300000, P = 11500000, O70 = { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' };
const day = n => new Date(Date.parse(h.today() + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${S + P} where id='${id}'`); };
const pay = (id, amount, x = {}, pid = 'x-' + uuid()) => h.must('staff', 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'م', note: '', ...x }, sendId: uuid() });
let no = 1000; const cheque = (id, amount, pid, note = '') => pay(id, amount, { kind: 'chq', due: day(40), no: String(++no), bank: 'ملی', ctype: 'sayad', payee: 'کلینیک', note }, pid);
const planRow = (id, amount, k) => cheque(id, amount, 'cq-' + id.slice(0, 36) + '-' + k + '-s0', 'از شرایط پرداخت طرح');
const surg = (id, name, actual) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); return h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual, planned: S + P, prs: P })); };
/* an operated file: diff = the more work, before = the cash received before the surgery */
let seq = 0; const file = async (diff, before = 18 * M, p = O70) => { const name = 'بیمار بابت ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, p); await pay(id, before); const r = await h.call('staff', 'toSurgery', { id }); if (!r.ok) await h.must('consultant', 'toSurgery', { id, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await surg(id, name, S + P + diff); return id; };
const fix = (id, diff) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return h.must('manager', 'surgFix', { ...q, n: 1, actual: S + P + diff, planned: S + P, prs: P, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() }); };
/* [owed today, the rest of the plan later, the difference is settled] in million */
const at = async id => { const w = (await h.must('staff', 'get', { id })).owe, o3 = (w.later || []).find(x => x.k === 'o3'); return [w.d / M, o3 ? o3.a / M : 0, h.sql(`select settle from plans where id='${id}'`)[0].settle]; };
const is = async (id, want, t) => { const v = await at(id); ok(J(v) === J(want), t, v); };
const asked = async id => { const x = (await h.must('staff', 'queue', { ver: '', qh: '' })).settle.find(v => v.id === id); return x ? (x.due === undefined ? x.diff : x.due) / M : 0; };
try {
  /* a correction after the difference was paid */
  for (const [t, by] of [['one cheque', cheque], ['cash', pay]]) {
    let a = await file(8 * M); await by(a, 8 * M); await is(a, [0, 7.3, 'done'], t + ' of the difference: closed'); await fix(a, 10 * M); await is(a, [2, 7.3, 'pending'], t + ', then more work: only the more is owed today'); ok(await asked(a) === 2, 'the settlement list says the same', await asked(a));
    a = await file(8 * M); await by(a, 8 * M); await fix(a, 7.5 * M); await is(a, [0, 6.8, 'pending'], t + ', then less work: nothing today');
  }
  const b = await file(7 * M); await cheque(b, 7 * M); await is(b, [0, 7.3, 'done'], 'a cheque of the difference close to the rest of the plan'); await fix(b, 10 * M); await is(b, [3, 7.3, 'pending'], 'stays for the difference after a correction');
  await h.travel(1); await pay(b, 3 * M); await is(b, [0, 7.3, 'done'], 'the 3,000,000 closes it'); await fix(b, 12 * M); await is(b, [2, 7.3, 'pending'], 'after a second correction too'); await cheque(b, 7300000); await is(b, [2, 0, 'pending'], 'the plan cheque pays the plan'); await pay(b, 2 * M); await is(b, [0, 0, 'done'], 'and all is paid');
  /* all that is owed today was paid */
  const c = await file(10 * M); await cheque(c, 8 * M); await is(c, [2, 7.3, 'pending'], 'a cheque larger than the rest of the plan is for the difference'); await h.travel(1); await pay(c, 2 * M); await is(c, [0, 7.3, 'done'], 'the rest of the difference in cash the next day');
  const d = await file(10 * M); await cheque(d, 12 * M); await is(d, [0, 5.3, 'done'], 'one cheque of more than the difference: the more is of the plan');
  const e = await file(7300000); await pay(e, 7300000); await is(e, [0, 7.3, 'done'], 'the difference is as much as the rest: the cash asked today closes it'); await cheque(e, 7300000); await is(e, [0, 0, 'done'], 'and the plan cheque pays the plan');
  const e2 = await file(7300000); await cheque(e2, 7300000); await is(e2, [7.3, 0, 'pending'], 'the same amount by the plan cheque: the difference stays');
  /* the plan's own cheques */
  const f = await file(5 * M); await cheque(f, 3650000); await is(f, [5, 3.65, 'pending'], 'the first of two plan cheques'); await h.travel(1); await cheque(f, 3650000); await is(f, [5, 0, 'pending'], 'the second on the next day: the difference is still owed'); await pay(f, 5 * M); await is(f, [0, 0, 'done'], 'and received');
  const g = await file(5 * M, 18 * M, { ...O70, n1: '3' }); for (const v of [2500000, 2400000, 2400000]) { await cheque(g, v); await h.travel(1); } await is(g, [5, 0, 'pending'], 'three plan cheques on three days');
  const i = await file(5 * M); await cheque(i, 7 * M); await is(i, [5, 0.3, 'pending'], 'a plan cheque a little smaller than the rest');
  const j = await file(5 * M); await planRow(j, 2 * M, 'a'); await h.travel(1); await is(j, [5, 5.3, 'pending'], 'a plan row of the sheet with another amount'); await cheque(j, 5300000, 'ic-' + uuid(), 'قسط ۱ از ۱'); await is(j, [5, 0, 'pending'], 'and an instalment cheque for what is left of the plan');
  const k = await file(5 * M); await planRow(k, 5 * M, 'a'); await is(k, [0, 7.3, 'done'], 'a row changed to exactly the difference is for it');
  const l = await file(5 * M); await cheque(l, 3 * M); await is(l, [2, 7.3, 'pending'], 'a part of the difference by another cheque'); await h.travel(1); await pay(l, 2 * M); await is(l, [0, 7.3, 'done'], 'and its rest');
  /* a plan of before exact amounts: 17,700,000 is enough, the page asked for 18,000,000 */
  const m = await file(5 * M, 10 * M); await cheque(m, 7300000); await is(m, [13, 0, 'pending'], 'the agreed cash is short: the plan cheque does not lower it'); await pay(m, 13 * M); await is(m, [0, 0, 'done'], 'and it is received with the difference');
  ok(!('diffPays' in (await h.must('staff', 'get', { id: b })).bal), 'the balance of the page has no list of payments');
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
