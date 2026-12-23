// closed-cash-day-payments.test.mjs (server): a cash record that is added, voided, refunded, deleted or restored on a day whose cash box is closed moves that
// day's stored expected cash and difference by the same amount; the counted cash never changes and ledger 1101 of that day keeps = the counted cash.
// Run: WORKER=<bundle> node closed-cash-day-payments.test.mjs
import * as A from '../../harness/audit/A.mjs';
import { DatabaseSync } from 'node:sqlite';
const { uuid } = A; const h = await A.start(); const M = 1e6; let bad = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c ? '' : ' ' + String(JSON.stringify(x)).slice(0, 700))); if (!c) bad++ };
const file = async nm => { const id = await h.add(nm); await h.plan(id, nm); await h.confirm(id, nm, 'book'); return id };
const pay = (role, id, amount, x = {}, pid = 'p-' + uuid()) => h.call(role, 'payAdd', { id, pid, pay: { kind: 'cash', pos: '', acct: '', part: 's', amount, by: 'آزمون', note: '', ...x }, sendId: uuid() });
const row = d => h.sql(`select * from cash where day='${d}'`)[0];
const led = async d => { await h.must('accountant', 'finSync', {}); return Number(h.sql(`select coalesce(sum(l.dr)-sum(l.cr),0) b from fin_line l where l.live=1 and l.acc='1101' and l.day<='${d}'`)[0].b) };
try {
  const a = await file('صندوق الف'), D0 = h.today();
  let r = await pay('staff', a, 10 * M); const p1 = r.id; await pay('staff', a, 5 * M);
  r = await h.must('accountant', 'cashClose', { day: D0, counted: String(15 * M), by: 'ح' }); ok(r.diff === 0, 'the day is closed: 15M expected, 15M counted', r);
  let exp = 15 * M;
  const same = async (move, t, x) => { exp += move; const c = row(D0), l = await led(D0); ok(c.counted === 15 * M && c.expected === exp && c.diff === 15 * M - exp && l === 15 * M, t, { want: exp, row: [c.expected, c.counted, c.diff], ledger: l, x });
    if (c.expected !== exp) exp = c.expected };
  // ---- payments
  const p2 = 'p-' + uuid(); r = await pay('accountant', a, 3 * M, {}, p2); await same(3 * M, 'the accountant adds 3M cash on the closed day', r);
  r = await pay('accountant', a, 3 * M, {}, p2); await same(0, 'the same payment sent again moves nothing', r); ok(r.ok && r.dup, 'it is answered as a repeat', r);
  r = await pay('accountant', a, 2 * M, { kind: 'chq', due: D0, no: '1234567890123456', bank: 'ملی' }); await same(0, 'a cheque moves nothing', r);
  r = await h.call('accountant', 'paySet', { pid: p1, st: 'del', note: 'آزمون' }); await same(-10 * M, 'the accountant voids 10M of the closed day', r);
  r = await h.call('accountant', 'paySet', { pid: p1, st: 'del', note: 'آزمون' }); await same(0, 'voiding it again moves nothing', r);
  { const p = await pay('accountant', a, 1 * M); await same(1 * M, 'one more payment', p); const [x, y] = await Promise.all([1, 2].map(() => h.call('accountant', 'paySet', { pid: p.id, st: 'del', note: 'آزمون' }))); await same(-1 * M, 'two voids at the same moment move it once', [x, y]); }
  // ---- expenses
  r = await h.call('accountant', 'expAdd', { sendId: uuid(), e: { day: D0, cat: 'supply', amount: 700000, pay: 'cash', note: 'آزمون' } }); await same(-700000, 'a cash expense on the closed day', r);
  r = await h.call('accountant', 'expAdd', { sendId: uuid(), e: { day: D0, cat: 'supply', amount: 900000, pay: 'card', note: 'آزمون' } }); await same(0, 'a card expense moves nothing', r);
  const eid = h.sql("select id from exp where pay='cash'")[0].id; r = await h.call('accountant', 'expDel', { eid }); await same(700000, 'the cash expense is deleted', r);
  r = await h.call('accountant', 'expDel', { eid }); await same(0, 'deleting it again moves nothing', r);
  // ---- refund in cash
  const b = await file('صندوق ب'); r = await pay('accountant', b, 60 * M); await same(60 * M, 'a 60M payment of a second file', r);
  await h.must('consultant', 'fx4Refund', { id: b, amount: 4 * M, note: 'استرداد آزمون', by: 'م' }); const rid = h.sql(`select id from refunds where plan='${b}'`)[0].id; await same(0, 'an unpaid refund moves nothing');
  r = await h.call('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }); await same(-4 * M, 'the refund is paid in cash', r);
  r = await h.call('accountant', 'refundPay', { rid, method: 'cash', by: 'ح' }); await same(0, 'paying it again moves nothing', r);
  // ---- money taken with an invoice
  const svc = h.sql("select id from fin_svc where name='معاینه'")[0].id, doc = h.sql("select id from fin_payee where kind='doctor' limit 1")[0].id, sid = uuid(), inv = { id: '', sendId: sid, day: D0, pname: 'مراجع بدون پرونده', phone: '09130000001', lines: [{ svc, payee: doc, qty: 1, price: 2 * M }], discC: 0, discD: 0, parts: 0, note: '', pays: [{ kind: 'cash', amount: 2 * M }] };
  r = await h.call('accountant', 'finInvSave', { inv }); const iid = r.id; await same(2 * M, 'cash taken with an invoice', r);
  r = await h.call('accountant', 'finInvSave', { inv }); await same(0, 'the same invoice form sent again moves nothing', r);
  r = await h.call('accountant', 'finInvVoid', { iid, note: 'آزمون' }); await same(-2 * M, 'the voided invoice takes its cash with it', r);
  // ---- a full delete and its restore
  r = await h.call('manager', 'm1Rep', { op: 'ptDel', id: b, by: 'مدیر' }); await same(-56 * M, 'a file deleted with its 60M payment and 4M cash refund', r); const tid = r.trash;
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid, by: 'مدیر' }); await same(56 * M, 'restoring the file puts it back', r);
  r = await h.call('manager', 'm1Rep', { op: 'ptRest', tid, by: 'مدیر' }); await same(0, 'restoring again moves nothing', r);
  // ---- the manager's correction keeps working, with the same step
  { const p = h.sql(`select id from pays where plan='${a}' and amount=${5 * M}`)[0].id; r = await h.call('manager', 'payEdit', { pid: p, reason: 'اصلاح آزمون', pay: { kind: 'cash', part: 's', amount: 4 * M, note: '' } }); await same(-1 * M, 'the manager corrects 5M to 4M', r); }
  // ---- a later day: a payment dated on the closed day; the later closed day opens from the count, so it does not move
  await h.travel(1); const D1 = h.today(); await pay('staff', a, 1 * M); await h.must('accountant', 'cashClose', { day: D1, counted: String(16 * M), by: 'ح' }); const n0 = row(D1);
  r = await pay('accountant', a, 2500000, { day: D0 }); await same(2500000, 'a payment received on the closed day, recorded a day later', r);
  { const n = row(D1); ok(n.expected === n0.expected && n.diff === n0.diff && n.opening === n0.opening, 'the next closed day is unchanged', [n0, n]); }
  // ---- a day closed before the expected cash was stored is left alone
  { const d = new DatabaseSync(h.sql('pragma database_list')[0].file); d.prepare('update cash set expected=null, opening=null, diff=0 where day=?').run(D0); d.close(); }
  r = await pay('accountant', a, 1 * M, { day: D0 }); { const c = row(D0); ok(r.ok && c.expected === null && c.diff === 0 && c.counted === 15 * M, 'an old close row without a stored expected cash is not touched', [r, c]); }
} catch (e) { ok(false, 'run', e.stack) }
h.stop(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0);
