// prepaid-file-difference.test.mjs (server): the whole file (surgery part 25,300,000 + prosthesis part 11,500,000) is paid before the surgery and the surgery costs more: the difference stays open and is asked for, the same everywhere, until exactly it is paid
// Run: WORKER=<bundle> node scripts/run-test.mjs tests/finance/surgery-part-rest/prepaid-file-difference.test.mjs
import { start, uuid, REC } from '../../harness/audit/A.mjs';
let bad = 0; const M = 1e6, J = (x, n = 600) => JSON.stringify(x === undefined ? null : x).slice(0, n);
const ok = (c, t, x) => { console.log((c ? 'ok   ' : 'FAIL ') + t + (c || x === undefined ? '' : ' ' + J(x))); if (!c) bad++; };
const h = await start(); const OLD = REC.queueAdd[0].req.id, S = 25300000, P = 11500000, ALL = S + P;
const CASH = { opt: '1', cs: '100', cp: '100' }, OPT2 = { opt: '2' }, O70 = { opt: '1', cs: '70', cp: '30', n1: '1', n3: '1' };
const terms = (id, pay) => { const d = JSON.parse(h.sql(`select data from plans where id='${id}'`)[0].data); d.pay = Object.assign({}, d.pay, { cs: '', cp: '', cash: '', n1: '', n3: '', disc: '0', c3: '' }, pay); d.parts = { S, P }; d.fx6b = 1; h.sql(`update plans set data='${JSON.stringify(d).replace(/'/g, "''")}', total=${ALL} where id='${id}'`); };
const pay = (id, amount, part = 's') => h.must('staff', 'payAdd', { id, pid: 'x-' + uuid(), pay: { kind: 'cash', pos: '', acct: '', part, amount, by: 'م', note: '' }, sendId: uuid() });
const surg = (id, name, diff, x = {}) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id).split('رضا آزمایشی').join(name)); delete q.action; q.session.at = new Date(Date.now() + h.off() * 864e5).toISOString(); q.sendId = uuid(); return h.must('surgery', 'surgSave', Object.assign(q, { pm: 1, dupOk: 1, finish: true, actual: ALL + diff, planned: ALL, prs: P }, x)); };
const fix = (id, diff) => { const q = JSON.parse(JSON.stringify(REC.surgSave[0].req).split(OLD).join(id)); delete q.action; return h.must('manager', 'surgFix', { ...q, n: 1, actual: ALL + diff, planned: ALL, prs: P, at0: 1, by: 'مدیر', cnt: 1, sendId: uuid() }); };
/* an operated file: before = [[amount, part], ...] paid before the surgery */
let seq = 0; const file = async (before, diff, terms1 = CASH) => { const name = 'بیمار پیش‌پرداخت ' + (++seq), id = await h.add(name); await h.plan(id, name); await h.confirm(id, name, 'book'); terms(id, terms1); for (const [a, p] of before) await pay(id, a, p); const r = await h.call('staff', 'toSurgery', { id }); if (!r.ok) await h.must('consultant', 'toSurgery', { id, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await surg(id, name, diff); return id; };
const settle = id => h.sql(`select settle from plans where id='${id}'`)[0].settle;
/* [owed now, later, settle], and every place says the same amount of the difference */
const is = async (id, want, t, due = want[0]) => {
  const g = await h.must('staff', 'get', { id }), w = g.owe, q = await h.must('staff', 'queue', { ver: '', qh: '' }), l = q.settle.find(x => x.id === id), later = (w.later || []).reduce((s, x) => s + x.a, 0), v = [w.d / M, later / M, settle(id)];
  const rows = h.sql(`select coalesce(sum(amount),0) a from pays where plan='${id}' and st='ok'`)[0].a, listed = l ? (l.due === undefined ? l.diff : l.due) / M : 0, say = { list: listed, part: g.bal.part.due === undefined ? 0 : g.bal.part.due / M, want: v[2] === 'pending' ? due : 0 };
  ok(J(v) === J(want), t, { v, w }); ok(say.list === say.want && (v[2] !== 'pending' || say.part === say.want), '  the settlement list and the file say the same', say);
  ok(Math.abs(w.d + later - Math.max(0, g.bal.rest)) < 1 && g.bal.paid + g.bal.rfPaid === rows, '  now and later are the rest; the payments are as recorded', { d: w.d, later, bal: g.bal });
  ok(!('prosAhead' in g.bal) && !('prosAheadLate' in g.bal), '  no inner field in the balance'); return g; };
const badge = async id => { const b = (await h.must('staff', 'queue', { ver: '', qh: '' })).rcmBal || {}; return (b[id] || {}).d || 0; };
const refused = async (id, amount) => { const r = await h.call('staff', 'settleDone', { id, pays: [{ kind: 'cash', amount }], by: 'م' }); return r.ok === false; };
try {
  for (const [t, before, O] of [['part s', [[ALL, 's']], CASH], ['no part', [[ALL, '']], CASH], ['split s / p', [[S, 's'], [P, 'p']], CASH], ['option 2', [[ALL, 's']], OPT2], ['70% agreed', [[ALL, 's']], O70]]) {
    const a = await file(before, 4 * M, O); await is(a, [4, 0, 'pending'], t + ': the difference is owed after the surgery'); ok(await badge(a) === 4 * M, '  the badge too', await badge(a));
    await pay(a, 100000, before[0][1]); const g = await is(a, [3.9, 0, 'pending'], t + ': after 100,000 it stays open for 3,900,000');
    ok(!h.sql(`select title from events where plan='${a}' and kind='settlePaid'`).length, '  the history does not say it is settled');
    /* the settlement sheet (partStillOwed): the part's cost less its money; ahead = the money of the prosthesis part recorded for the surgery part */
    const c = g.bal.part, sp = before.filter(x => x[1] !== 'p').reduce((s, x) => s + x[0], 100000); ok(c.S + (c.ahead || 0) - sp === 3900000, '  the sheet asks for it in the surgery part', c);
    ok(await refused(a, 4 * M), '  no more than it is taken'); await pay(a, 3900000, before[0][1]); await is(a, [0, 0, 'done'], t + ': paid exactly, it closes'); ok(await refused(a, 1000), '  and is not taken again');
  }
  { const a = await file([[ALL, 's']], 4 * M); h.sql(`update plans set data=json_set(data,'$.h.file','T-7') where id='${a}'`); h.sql(`insert into rxlog (id, plan, at, by) values ('rx-7','${a}','${new Date(Date.now() + h.off() * 864e5 + 1000).toISOString()}','x')`); const r = await h.call('staff', 'discharge', { id: a, by: 'م' }); ok(r.ok === false && /^ACK\|4000000/.test(r.error || ''), 'the discharge asks for the difference', r);
    await h.must('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 1 * M }], by: 'م' }); const L = h.tasks(a).filter(x => x.kind === 'collect' && !Number(x.done)); ok(L.length === 1 && /3000000/.test(L[0].info), 'the settlement form with a part of it leaves a task for the rest', L); }
  { const a = await file([[ALL, 's']], 4 * M); await pay(a, 4 * M, 'p'); await is(a, [0, 0, 'done'], 'paid as prosthesis money while that part is full: closed too'); }
  /* already paid */
  { const a = await file([[ALL + 4 * M, 's']], 4 * M); await is(a, [0, 0, 'pending'], 'the difference was paid before the surgery too: nothing is asked'); ok(await refused(a, 4 * M), '  nor taken'); }
  { const a = await file([[S, 's']], 4 * M); await is(a, [4, 11.5, 'pending'], 'only the surgery part paid before'); await pay(a, 4 * M); await is(a, [0, 11.5, 'done'], 'the difference paid after the surgery closes it, the prosthesis later'); await pay(a, P); await fix(a, 6 * M); await is(a, [2, 0, 'pending'], 'the rest of the file paid, then a correction: only the more is asked'); await pay(a, 2 * M); await is(a, [0, 0, 'done'], 'and paid'); }
  { const a = await file([[S, 's']], 4 * M); await h.must('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 4 * M }], by: 'م' }); await pay(a, P); await fix(a, 6 * M); await is(a, [2, 0, 'pending'], 'the form received the difference, the rest paid, then a correction: only the more'); await h.must('staff', 'settleDone', { id: a, pays: [], by: 'م' }); await is(a, [2, 0, 'done'], '  left for later it is still owed'); ok(h.tasks(a).some(x => x.kind === 'collect' && !Number(x.done) && /2000000/.test(x.info)), '  with a collection task', h.tasks(a)); }
  { const a = await file([[S, 's']], 4 * M); await pay(a, 10 * M); await is(a, [0, 5.5, 'done'], 'more than the difference after the surgery: the more is of the prosthesis'); }
  { const a = await file([[S, 's']], 0); await pay(a, P); await fix(a, 4 * M); await is(a, [4, 0, 'pending'], 'paid in full after the surgery, then a correction: the difference is asked'); await pay(a, 100000); await is(a, [3.9, 0, 'pending'], '  and stays after 100,000'); await fix(a, 5 * M); await is(a, [4.9, 0, 'pending'], '  a second correction counts what was paid'); await pay(a, 4900000); await is(a, [0, 0, 'done'], '  and closes when paid'); }
  { const a = await file([[ALL, 's']], 4 * M); await pay(a, 4 * M); await fix(a, 7 * M); await is(a, [3, 0, 'pending'], 'prepaid, the difference paid, then more work: only the more'); await fix(a, 4 * M); await is(a, [0, 0, settle(a)], 'and corrected back: nothing'); }
  { const a = await file([[30 * M, 's']], 4 * M); await is(a, [4, 6.8, 'pending'], 'a part of the prosthesis paid before the surgery: the difference now, the rest of the prosthesis later'); await pay(a, 4 * M); await is(a, [0, 6.8, 'done'], 'and paid'); }
  { const a = await file([[ALL, 's']], 4 * M); await h.must('consultant', 'settleDone', { id: a, pays: [], waive: { amount: 4 * M, note: 'گارانتی' }, by: 'م' }); await is(a, [0, 0, 'done'], 'the difference forgiven: nothing is owed'); }
  { const a = await file([[ALL, 's']], 0); await is(a, [0, 0, settle(a)], 'no difference: nothing is owed'); }
  /* money given back before the surgery cost more is not money of the difference */
  const payBack = async id => { for (const x of h.sql(`select id from refunds where plan='${id}' and st='open'`)) await h.must('accountant', 'refundPay', { rid: x.id, method: 'cash', by: 'م' }); };
  const back = async (id, amount) => { await h.must('consultant', 'fx4Refund', { id, amount: String(amount), note: 'آزمون استرداد', by: 'م' }); await payBack(id); };
  for (const [t, before, O] of [['part s', [[ALL + 4 * M, 's']], CASH], ['split s / p', [[S + 4 * M, 's'], [P, 'p']], OPT2], ['70% agreed', [[ALL + 4 * M, 's']], O70]]) {
    const n = 'بیمار استرداد ' + (++seq), a = await h.add(n); await h.plan(a, n); await h.confirm(a, n, 'book'); terms(a, O); for (const [v, p] of before) await pay(a, v, p); await back(a, 4 * M);
    const r = await h.call('staff', 'toSurgery', { id: a }); if (!r.ok) await h.must('consultant', 'toSurgery', { id: a, ok: 1, force: 1, payAck: 'آزمون آزمون', by: 'م' }); await surg(a, n, 4 * M);
    await is(a, [4, 0, 'pending'], 'overpaid and given back before the surgery, ' + t + ': the difference is owed'); await h.must('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 4 * M }], by: 'م' }); await is(a, [0, 0, 'done'], '  and the form takes it'); }
  { const a = await file([[ALL, 's']], -2 * M); await h.must('staff', 'settleDone', { id: a, pays: [], refund: { amount: 2 * M, note: 'برگشت' }, by: 'م' }); await payBack(a); await fix(a, 3 * M); await is(a, [3, 2, 'pending'], 'less work, given back, then more work: the difference is all of it', 5); await h.must('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 5 * M }], by: 'م' }); await is(a, [0, 0, 'done'], '  and the form takes it'); }
  /* given back after the surgery, then more work */
  for (const [t, O, now] of [['100%', CASH, 3], ['70% agreed', O70, 0]]) for (const way of ['form', 'sheet']) {
    const a = await file([[ALL, 's']], 0, O); await pay(a, 3 * M); await back(a, 3 * M); await fix(a, 3 * M); await is(a, [now, 3 - now, 'pending'], 'given back after the surgery, then more work, ' + t + ', ' + way, 3);
    ok(await refused(a, 3100000), '  no more than it'); if (way === 'form') await h.must('staff', 'settleDone', { id: a, pays: [{ kind: 'cash', amount: 3 * M }], by: 'م' }); else await pay(a, 3 * M); await is(a, [0, 0, 'done'], '  taken, and closed'); }
  { const a = await file([[S, 's']], 0); await pay(a, P + 1 * M, 'p'); await back(a, 1 * M); await fix(a, 4 * M); await is(a, [4, 0, 'pending'], 'too much paid for the prosthesis and given back: only the difference'); await pay(a, 4 * M); await is(a, [0, 0, 'done'], '  and closed'); }
} catch (e) { bad++; console.log('ERR', String(e && e.stack || e).slice(0, 900)); }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
